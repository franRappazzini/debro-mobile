import catalog from './catalog.json' with { type: 'json' }

type Get = (path: string) => Promise<any>
export function platform(token: string, signal: AbortSignal): Get {
  if (!token || /\s/.test(token)) throw Error('Missing session')
  return async (path) => {
    const response = await fetch('https://app.debro.finance/api/' + path, {
      signal,
      headers: { Authorization: 'Bearer ' + token },
      credentials: 'omit',
      redirect: 'error',
    })
    if (!response.ok) throw Error('Platform unavailable')
    return response.json()
  }
}
export async function association(get: Get, id: string, now = Date.now) {
  const session = await get('auth/session')
  if (!id || session?.user?.id !== id || !Number.isSafeInteger(session.expiresAt) || session.expiresAt * 1000 <= now())
    throw Error('Invalid session')
  const result = await get('portfolio?view=association')
  const wallets: unknown = result.associatedWallets
  if (
    result.network !== 'mainnet' ||
    !Array.isArray(wallets) ||
    !wallets.every((w) => typeof w === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)) ||
    session.expiresAt * 1000 <= now()
  )
    throw Error('Invalid association')
  return { wallets: wallets as string[], expires: session.expiresAt * 1000 }
}
const decimal = (value: unknown) =>
  typeof value === 'string' && value.length <= 80 && /^-?\d+(\.\d+)?$/.test(value) ? value : null
export async function positions(get: Get, wallet: string) {
  const data = await get('portfolio?wallet=' + encodeURIComponent(wallet))
  if (
    data.cluster !== 'mainnet' ||
    data.walletCount !== 1 ||
    !data.associatedWallets?.includes(wallet) ||
    data.positionsStatus !== 'fresh' ||
    !Array.isArray(data.positions) ||
    !Number.isSafeInteger(data.fetchedAt)
  )
    throw Error('Unavailable holdings')
  return {
    at: data.fetchedAt,
    rows: data.positions.map(
      (p: { asset: { mint: string }; uiAmount: string; decimals: number; quantityValidUntil?: number }) => {
        const asset = catalog.find((a) => a.mint === p.asset.mint)
        if (
          !asset ||
          p.decimals !== 8 ||
          !decimal(p.uiAmount) ||
          p.uiAmount.startsWith('-') ||
          (p.quantityValidUntil !== undefined && p.quantityValidUntil <= Date.now())
        )
          throw Error('Unverified position')
        return { symbol: asset.symbol, amount: p.uiAmount }
      },
    ) as { symbol: string; amount: string }[],
  }
}
export async function profit(get: Get, wallet: string) {
  const data = await get('portfolio/pnl?wallet=' + encodeURIComponent(wallet))
  if (!Number.isSafeInteger(data.retrievedAt) || !Array.isArray(data.tokens)) throw Error('Unavailable P&L')
  return {
    at: data.retrievedAt,
    complete: data.complete === true,
    rows: data.tokens.map(
      (t: {
        mint: string
        network: string
        decimals: number
        realizedPnlUsd: string
        unrealizedPnlUsd: string | null
        averageBuyPriceUsd: string | null
      }) => {
        const asset = catalog.find((a) => a.mint === t.mint)
        if (!asset || t.network !== 'solana' || t.decimals !== 8) throw Error('Unverified P&L')
        return {
          symbol: asset.symbol,
          realized: decimal(t.realizedPnlUsd),
          unrealized: decimal(t.unrealizedPnlUsd),
          average: decimal(t.averageBuyPriceUsd),
        }
      },
    ) as { symbol: string; realized: string | null; unrealized: string | null; average: string | null }[],
  }
}

// Indicative only. Never merge these values into the portfolio or trade inputs.
export async function indicative(get: Get, symbol: string) {
  const asset = catalog.find((a) => a.symbol === symbol)
  if (!asset) throw Error('Unknown asset')
  const id = symbol.toLowerCase()
  const { assets } = await get('assets/market-data?asset=' + encodeURIComponent(id))
  const row = assets?.[0]
  if (
    !Array.isArray(assets) ||
    assets.length !== 1 ||
    row.assetId !== id ||
    row.network !== 'solana-mainnet' ||
    row.mint !== asset.mint ||
    row.priceScope !== 'individual_xstock' ||
    row.priceFreshness !== 'fresh' ||
    !Number.isSafeInteger(row.priceRetrievedAt) ||
    !decimal(row.indicativePriceUsd) ||
    !(Number(row.indicativePriceUsd) > 0)
  )
    throw Error('Unavailable price')
  return {
    price: String(row.indicativePriceUsd),
    at: Number(row.priceRetrievedAt),
    change: decimal(row.change24hPercent),
    volume: decimal(row.volume24hUsd),
  }
}
