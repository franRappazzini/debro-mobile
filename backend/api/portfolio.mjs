import { fail, route } from '../lib/http.mjs'
import { portfolio } from '../lib/chain.mjs'

// The first signed APK expects exactly these seven balances.
const legacy = new Set(['AAPLx', 'NVDAx', 'TSLAx', 'SPYx', 'QQQx', 'USDC', 'SOL'])
const firstRelease = route('portfolio', ['wallet'], async ({ wallet }) => {
  const snapshot = await portfolio(wallet)
  return { ...snapshot, balances: snapshot.balances.filter(b => legacy.has(b.symbol)) }
})
const expanded = route('portfolio', ['wallet', 'catalog'], ({ wallet, catalog }) => {
  if (catalog !== '2') fail(400, 'Invalid catalog')
  return portfolio(wallet)
})

export default function handler(req, res) {
  return (req.url.includes('&') ? expanded : firstRelease)(req, res)
}
