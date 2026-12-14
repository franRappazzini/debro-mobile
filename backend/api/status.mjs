import { route } from '../lib/http.mjs'
import { status } from '../lib/trade.mjs'
export default route('status', ['signature'], status)
