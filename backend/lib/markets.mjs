import { equities } from './catalog.mjs'
import { readJson, fail } from './http.mjs'

// Only the catalog and fifteen asset/range pairs can enter these maps.
const cache = new Map()
const pending = new Map()
let blockedUntil = 0
async function cached(path, ttl, normalize) {
  const last = cache.get(path)
  if (last && Date.now() - last.at < ttl) return last.value
  if (pending.has(path)) return pending.get(path)
  if (Date.now() < blockedUntil) fail(429, 'Rate limited')
  const pro = process.env.COINGECKO_API_KEY
  const demo = process.env.COINGECKO_DEMO_API_KEY
  const headers = pro ? { 'x-cg-pro-api-key': pro } : demo ? { 'x-cg-demo-api-key': demo } : {}
  const origin = pro ? 'https://pro-api.coingecko.com' : 'https://api.coingecko.com'
  const request = readJson(origin + '/api/v3' + path, { headers })
    .then(normalize)
    .then(value => {
      cache.set(path, { value, at: Date.now() })
      return value
    })
    .catch(error => {
      if (error.status === 429) blockedUntil = Date.now() + 60000
      throw error
    })
    .finally(() => pending.delete(path))
  pending.set(path, request)
  return request
}

function logo(image) {
  if (typeof image !== 'string' || image.length > 512) return null
  try {
    const url = new URL(image)
    if (url.protocol === 'https:' && !url.username && !url.password &&
      ['coin-images.coingecko.com', 'assets.coingecko.com'].includes(url.host)) return url.href
  } catch { /* Missing logos use the ticker. */ }
  return null
}

export function normalizeMarkets(rows, now = Date.now()) {
  if (!Array.isArray(rows) || rows.length > equities.length ||
    new Set(rows.map(r => r.id)).size !== rows.length) fail(502, 'Invalid market response')
  const assets = equities.map(({ id, symbol, mint, name }) => {
    const row = rows.find(r => r.id === id && r.symbol === symbol.toLowerCase())
    const time = typeof row?.last_updated === 'string' ? Date.parse(row.last_updated) : NaN
    const updatedAt = time > 0 && time <= now + 60000 ? time : null
    const price = updatedAt && Number.isFinite(row.current_price) && row.current_price > 0 ? row.current_price : null
    const change = price && Number.isFinite(row.price_change_percentage_24h) ? row.price_change_percentage_24h : null
    return {symbol, mint, name, image: logo(row?.image), price, change, updatedAt}
  })
  if (!assets.some(a => a.price !== null)) fail(502, 'Markets unavailable')
  return {assets}
}

export function markets() {
  return cached('/coins/markets?vs_currency=usd&ids=' + equities.map(a => a.id).join(','), 60000, normalizeMarkets)
}

export function history({ symbol, days }) {
  const asset = equities.find(a => a.symbol === symbol)
  if (!asset || !['1', '7', '30'].includes(days)) fail(400, 'Invalid range or symbol')
  return cached('/coins/' + asset.id + '/market_chart?vs_currency=usd&days=' + days, 300000, data => {
    const points = data?.prices
    if (!Array.isArray(points) || points.length < 2 || points.length > 1000 ||
      !points.every((p, i) => Array.isArray(p) && p.length === 2 && Number.isSafeInteger(p[0]) &&
        p[0] > (i ? points[i-1][0] : 0) && p[0] <= Date.now() + 60000 &&
        Number.isFinite(p[1]) && p[1] > 0)) fail(502, 'History unavailable')
    return { prices: points }
  })
}
