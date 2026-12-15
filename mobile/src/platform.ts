import type { Position } from './valuation'
import catalog from './catalog.json' with { type: 'json' }

const production = 'https://app.debro.finance'
const target = process.env.EXPO_PUBLIC_DEBRO_INTEGRATION_ORIGIN
export const integrationOrigin =
  target && target === 'https://debro-mobile-integration-m98l6olji.vercel.app' ? target : null
export type Get = (path: string, body?: object) => Promise<any>
// Sanitized failure details from the DeBro API. Only the closed error code,
// reason and the server's already user-facing message are retained; never the
// token, wallet signature or raw response body.
export class PlatformError extends Error {
  readonly status: number
  readonly code: string
  readonly reason: string
  readonly diagnostic: string
  readonly detail: string
  constructor(status: number, raw: unknown) {
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const code = typeof body.error === 'string' && /^[a-z0-9_]{1,40}$/.test(body.error) ? body.error : ''
    const reason = typeof body.reason === 'string' && /^[a-z0-9_-]{1,60}$/.test(body.reason) ? body.reason : ''
    const diagnostic =
      body.diagnostic && typeof body.diagnostic === 'object' && typeof (body.diagnostic as any).code === 'string' &&
      /^[a-z0-9_]{1,40}$/.test((body.diagnostic as any).code)
        ? (body.diagnostic as any).code
        : ''
    const detail = typeof body.message === 'string' && body.message.length <= 160 ? body.message : ''
    super('Platform unavailable')
    this.name = 'PlatformError'
    this.status = status
    this.code = code
    this.reason = reason
    this.diagnostic = diagnostic
    this.detail = detail
  }
}
export function platform(token: string, signal: AbortSignal, scope = '', integration = false): Get {
  if (!token || /\s/.test(token)) throw Error('Missing session')
  return async (path, body) => {
    const origin = integration ? integrationOrigin : production
    if (!origin || (body && !integration)) throw Error('Integration unavailable')
    const response = await fetch(origin + '/api/' + path, {
      signal,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(scope ? { 'X-DeBro-Session-Scope': scope } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      credentials: 'omit',
      redirect: 'error',
    })
    if (!response.ok) throw new PlatformError(response.status, await response.json().catch(() => null))
    const data = await response.json()
    if (path === 'auth/session') return { ...data, scope: response.headers.get('x-debro-session-scope') }
    return data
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
  if (session.scope && result.sessionScope !== session.scope) throw Error('Session changed')
  return {
    wallets: wallets as string[],
    expires: session.expiresAt * 1000,
    scope: String(result.sessionScope ?? ''),
    kinds: result.walletKinds as Record<string, string> | undefined,
  }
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
    availableUsdc: data.fundsStatus === 'fresh' ? units(data.usdcAvailableAtoms, 6) : null,
    usdc: data.fundsStatus === 'fresh' ? units(data.usdcTotalAtoms, 6) : null,
    sol: data.fundsStatus === 'fresh' ? units(data.solLamports, 9) : null,
    rows: data.positions.flatMap(
      (p: {
        asset: Position['asset']
        uiAmount: string
        rawAmount?: string
        multiplier?: number
        decimals: number
        indicativeValueUsd?: number
        quantityValidUntil?: number
        multiplierChangeAt?: number
      }) => {
        const asset = catalog.find((a) => a.mint === p.asset.mint)
        if (!asset || p.decimals !== 8 || !decimal(p.uiAmount) || p.uiAmount.startsWith('-'))
          throw Error('Unverified position')
        // Expired quantity evidence is skipped; it must not hide every other balance.
        if (p.quantityValidUntil !== undefined && p.quantityValidUntil <= Date.now()) return []
        return [
          {
            symbol: asset.symbol,
            amount: p.uiAmount,
            rawAtoms:
              typeof p.rawAmount === 'string' && /^\d{1,20}$/.test(p.rawAmount) ? p.rawAmount : null,
            multiplier:
              typeof p.multiplier === 'number' && Number.isFinite(p.multiplier) && p.multiplier > 0
                ? p.multiplier
                : null,
            evidence: p as Position,
            expires: p.multiplierChangeAt ?? p.quantityValidUntil,
            value:
              typeof p.indicativeValueUsd === 'number' &&
              Number.isFinite(p.indicativeValueUsd) &&
              p.indicativeValueUsd >= 0
                ? p.indicativeValueUsd
                : null,
          },
        ]
      },
    ) as {
      symbol: string
      amount: string
      rawAtoms: string | null
      multiplier: number | null
      value: number | null
      evidence: Position
      expires?: number
    }[],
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

export function units(raw: unknown, places: number) {
  if (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw)) return null
  const digits = raw.padStart(places + 1, '0')
  return (digits.slice(0, -places) + '.' + digits.slice(-places)).replace(/\.?0+$/, '')
}
export async function historyPage(get: Get, wallet: string, before = '') {
  const result = await get(
    'trading/investment-history?wallet=' +
      encodeURIComponent(wallet) +
      (before ? '&before=' + encodeURIComponent(before) : ''),
  )
  if (result.network !== 'mainnet' || !Array.isArray(result.trades) || result.trades.length > 15)
    throw Error('History unavailable')
  return {
    next: typeof result.nextCursor === 'string' ? result.nextCursor : null,
    rows: result.trades.map(
      (row: {
        id: string
        asset: { mint: string }
        side: string
        quantity: string | null
        blockTimeMs: number | null
        investment: { usdc: string | null; signature?: string | null }
      }) => {
        const asset = catalog.find((a) => a.mint === row.asset.mint)
        if (!asset || !['buy', 'sell'].includes(row.side) || typeof row.id !== 'string') throw Error('Unknown trade')
        return {
          id: row.id,
          symbol: asset.symbol,
          side: row.side,
          quantity: decimal(row.quantity),
          cash: decimal(row.investment?.usdc),
          at: Number.isSafeInteger(row.blockTimeMs) && row.blockTimeMs! > 0 ? row.blockTimeMs : null,
          signature:
            typeof row.investment?.signature === 'string' &&
            /^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(row.investment.signature)
              ? row.investment.signature
              : null,
        }
      },
    ) as {
      id: string
      symbol: string
      side: string
      quantity: string | null
      cash: string | null
      at: number | null
      signature: string | null
    }[],
  }
}
export async function assetHistory(get: Get, asset: { symbol: string; mint: string }, days: number, now = Date.now) {
  if (![1, 7, 30].includes(days)) throw Error('Invalid range')
  const assetId = asset.symbol.toLowerCase()
  const data = await get('assets/history?asset=' + encodeURIComponent(assetId) + '&days=' + days)
  const current = now()
  if (
    data?.network !== 'solana-mainnet' ||
    data.assetId !== assetId ||
    data.symbol !== asset.symbol ||
    data.mint !== asset.mint ||
    data.days !== days ||
    data.source !== 'CoinGecko' ||
    !Number.isSafeInteger(data.retrievedAt) ||
    data.retrievedAt <= 0 ||
    data.retrievedAt > current + 60000 ||
    !Array.isArray(data.prices) ||
    data.prices.length < 2 ||
    data.prices.length > 1000
  )
    throw Error('Invalid history')
  let previous = 0
  const points = data.prices.map((point: unknown) => {
    if (!Array.isArray(point) || point.length !== 2) throw Error('Invalid history')
    const [at, price] = point
    if (
      typeof at !== 'number' ||
      !Number.isSafeInteger(at) ||
      at <= previous ||
      at <= 0 ||
      at > current + 60000 ||
      typeof price !== 'number' ||
      !Number.isFinite(price) ||
      price <= 0
    )
      throw Error('Invalid history')
    previous = at
    return [at, price] as [number, number]
  })
  if (points[0][0] < current - (days + 2) * 86_400_000) throw Error('Invalid history')
  return points
}

export async function marketObservations(get: Get) {
  const { assets } = await get('assets/market-data')
  if (!Array.isArray(assets) || !assets.length || assets.length > 500) throw Error('Invalid market feed')
  return assets
}
export async function marketRows(get: Get) {
  return projectMarkets(await marketObservations(get))
}
export function projectMarkets(assets: any[]) {
  return assets.flatMap((row) => {
    const a = catalog.find((a) => a.mint === row?.mint)
    if (
      !a ||
      row.assetId !== a.symbol.toLowerCase() ||
      row.network !== 'solana-mainnet' ||
      row.priceScope !== 'individual_xstock' ||
      row.priceFreshness !== 'fresh' ||
      !decimal(row.indicativePriceUsd)
    )
      return []
    return [
      {
        symbol: a.symbol,
        mint: a.mint,
        price: Number(row.indicativePriceUsd),
        image: row.imageUrl,
        sparkline: row.sparkline7d,
        updatedAt: row.priceRetrievedAt,
        change: decimal(row.change24hPercent) ? Number(row.change24hPercent) : null,
      },
    ]
  })
}
