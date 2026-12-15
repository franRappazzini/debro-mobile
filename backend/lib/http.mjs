// Vercel provides x-real-ip. Per-instance limits complement platform firewall limits.
const counts = new Map()
let minute = 0
export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

export function limit(req, scope, max) {
  const now = Math.floor(Date.now() / 60000)
  if (now !== minute) {
    minute = now
    counts.clear()
  }
  const key = scope + '/' + String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').slice(0, 64)
  const hits = counts.get(key) || 0
  const total = counts.get(scope) || 0
  if (hits >= max || total >= max * 20 || (!hits && counts.size >= 4096)) fail(429, 'Rate limited')
  counts.set(scope, total + 1)
  counts.set(key, hits + 1)
}

export async function readJson(url, init = {}, max = 512_000) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8500) })
  if (!response.ok) {
    await response.body?.cancel()
    fail(response.status === 429 ? 429 : 502, 'Upstream unavailable')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > max) fail(502, 'Response too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function route(name, keys, handle) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    try {
      if (req.method !== 'GET') fail(405, 'GET required')
      limit(req, name, name === 'portfolio' ? 15 : name === 'status' ? 30 : 60)
      if (req.url.length > 256) fail(400, 'Invalid request')
      const params = new URL(req.url, 'https://localhost').searchParams
      if (params.size !== keys.length || !keys.every(k => params.getAll(k).length === 1)) fail(400, 'Invalid query')
      return res.status(200).json(await handle(Object.fromEntries(params)))
    } catch (error) {
      const code = [400, 405, 429, 503].includes(error.status) ? error.status : 502
      if (code === 429) res.setHeader('Retry-After', '60')
      return res.status(code).json({ error: ({
        400: 'Invalid request', 405: 'GET required', 429: 'Rate limited. Try again in one minute.'
      })[code] || 'Data unavailable. Please retry later.' })
    }
  }
}
