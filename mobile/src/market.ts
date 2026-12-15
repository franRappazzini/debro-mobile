import { createMMKV } from 'react-native-mmkv'
import catalog from './catalog.json'
import { empty, normalize, type Asset } from './marketData'
export { stale } from './marketData'
export type { Asset } from './marketData'
const symbols = ['AAPLx', 'NVDAx', 'TSLAx', 'SPYx', 'QQQx']
export const supported = (symbol: string) => symbols.includes(symbol)
export const live = symbols.map((symbol) => catalog.find((a) => a.symbol === symbol)!)
export const fallback = [...live, ...catalog.filter((a) => !supported(a.symbol))].map(empty)
const cache = createMMKV({ id: 'debro.public.mainnet.v1' })
function restore<T>(key: string, validate: (data: unknown) => T): T | undefined {
  try {
    const raw = cache.getString(key)
    if (!raw) return
    const { at, data } = JSON.parse(raw)
    if (Number.isSafeInteger(at) && at <= Date.now() && Date.now() - at < 86400000) return validate(data)
  } catch {
    /* Ignore corrupt cache entries. */
  }
}
function save(key: string, data: unknown) {
  try {
    cache.set(key, JSON.stringify({ at: Date.now(), data }))
  } catch {
    /* Live results remain usable. */
  }
}
const validateMarkets = (data: unknown) => normalize(data, fallback, Date.now())
export const cachedMarkets = () => restore('markets', validateMarkets)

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
  const result = validateMarkets(assets)
  save('markets', assets)
  return result
}
export type Point = [number, number]
export async function history(symbol: string, days: number): Promise<Point[]> {
  const { prices } = await read('history?symbol=' + encodeURIComponent(symbol) + '&days=' + days)
  const result = validateHistory(prices)
  save(symbol + ':' + days, result)
  return result
}
export const cachedHistory = (symbol: string, days: number) => restore(symbol + ':' + days, validateHistory)
function validateHistory(prices: unknown): Point[] {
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
export const stamp = (time: number) =>
  new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
export const clock = (time: number) =>
  new Date(time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const compact = (n: number | null) =>
  n === null
    ? 'Unavailable'
    : new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        notation: 'compact',
        maximumFractionDigits: 2,
      }).format(n)
