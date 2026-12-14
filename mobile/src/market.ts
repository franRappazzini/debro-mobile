import catalog from './catalog.json'
export type Asset = (typeof catalog)[number] & {
  image: string | null
  price: number | null
  change: number | null
  updatedAt: number | null
}
export const fallback: Asset[] = catalog.map((a) => ({ ...a, price: null, image: null, change: null, updatedAt: null }))
export const origin = 'https://debro-mobile-api.vercel.app'
export async function read(path: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 14000)
  try {
    const response = await fetch(origin + '/api/' + path, { signal: controller.signal })
    if (response.status === 429) throw Error('Rate limited. Try again in a minute.')
    if (!response.ok) throw Error('Data unavailable')
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}
export async function markets(): Promise<Asset[]> {
  const { assets } = await read('markets')
  if (!Array.isArray(assets) || assets.length !== catalog.length) throw Error('Invalid catalog')
  return catalog.map((a) => {
    const row = assets.find((r) => r.symbol === a.symbol && r.mint === a.mint)
    if (!row) throw Error('Unverified mint')
    const updatedAt =
      Number.isSafeInteger(row.updatedAt) && row.updatedAt > 0 && row.updatedAt <= Date.now() + 60000
        ? row.updatedAt
        : null
    const price = updatedAt && Number.isFinite(row.price) && row.price > 0 ? row.price : null
    return {
      ...a,
      updatedAt,
      price,
      change: price && Number.isFinite(row.change) ? row.change : null,
      image:
        typeof row.image === 'string' && /^https:\/\/(coin-images|assets)\.coingecko\.com\//.test(row.image)
          ? row.image
          : null,
    }
  })
}
export type Point = [number, number]
export async function history(symbol: string, days: number): Promise<Point[]> {
  const { prices } = await read('history?symbol=' + encodeURIComponent(symbol) + '&days=' + days)
  if (
    !Array.isArray(prices) ||
    prices.length < 2 ||
    prices.length > 1000 ||
    !prices.every(
      (p, i) =>
        Array.isArray(p) &&
        Number.isSafeInteger(p[0]) &&
        p[0] > (i ? prices[i - 1][0] : 0) &&
        p[0] <= Date.now() + 60000 &&
        Number.isFinite(p[1]) &&
        p[1] > 0,
    )
  )
    throw Error('Invalid history')
  return prices
}
export const usd = (n: number | null) =>
  n === null ? 'Unavailable' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
export const stale = (a: Asset) => !a.updatedAt || Date.now() - a.updatedAt > 600000
