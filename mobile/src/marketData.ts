export type Listing = { symbol: string; name: string; mint: string; kind?: string }
type Fields = [
  'price',
  'change',
  'updatedAt',
  'volume24h',
  'high24h',
  'low24h',
  'marketCap',
  'change7d',
  'liquidityUsd',
  'liquidityAt',
]
export type Asset = Listing & { image: string | null; sparkline?: number[] } & Record<Fields[number], number | null>
export function empty(a: Listing): Asset {
  return {
    ...a,
    image: null,
    price: null,
    change: null,
    updatedAt: null,
    volume24h: null,
    marketCap: null,
    high24h: null,
    low24h: null,
    change7d: null,
    liquidityUsd: null,
    liquidityAt: null,
  }
}
function timestamp(value: unknown, now: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= now + 60000 ? value : null
}
function positive(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}
function movement(n: unknown) {
  return typeof n === 'number' && Number.isFinite(n) && n >= -100 ? n : null
}
export function normalize(rows: unknown, list: Listing[], now: number): Asset[] {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > list.length ||
    new Set(rows.map((r) => r?.symbol)).size !== rows.length
  )
    throw Error('Invalid catalog')
  return list.map((a) => {
    const r = rows.find((row) => row?.symbol === a.symbol)
    if (!r) return empty(a)
    if (r.mint !== a.mint) throw Error('Unverified mint')
    const updatedAt = timestamp(r.updatedAt, now)
    const price = updatedAt ? positive(r.price) : null
    const liquidityAt = timestamp(r.liquidityAt, now)
    const low = positive(r.low24h),
      high = positive(r.high24h)
    const validRange = updatedAt && low && high && low <= high
    return {
      ...a,
      sparkline:
        Array.isArray(r.sparkline) &&
        r.sparkline.length >= 2 &&
        r.sparkline.length <= 300 &&
        r.sparkline.every((p: unknown) => typeof p === 'number' && Number.isFinite(p) && p > 0)
          ? r.sparkline
          : undefined,
      updatedAt,
      price,
      liquidityAt,
      liquidityUsd: liquidityAt ? positive(r.liquidityUsd) : null,
      change: price ? movement(r.change) : null,
      change7d: price ? movement(r.change7d) : null,
      marketCap: updatedAt ? positive(r.marketCap) : null,
      volume24h: updatedAt ? positive(r.volume24h) : null,
      low24h: validRange ? low : null,
      high24h: validRange ? high : null,
      image:
        typeof r.image === 'string' && /^https:\/\/(coin-images|assets)\.coingecko\.com\//.test(r.image)
          ? r.image
          : null,
    }
  })
}
export function stale(a: Asset, now: number = Date.now()) {
  return !a.updatedAt || now - a.updatedAt > 600000 || a.updatedAt > now + 60000
}
