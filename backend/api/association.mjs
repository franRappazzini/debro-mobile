// MWA Android's verifier requires the literal MIME type without a charset.
import links from '../lib/assetlinks.json' with {type:'json'}
export default function association(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'public, max-age=300')
  res.end(Buffer.from(JSON.stringify(links)))
}
