import { route } from '../lib/http.mjs'
import { history } from '../lib/markets.mjs'
export default route('history', ['symbol', 'days'], history)
