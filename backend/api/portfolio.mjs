import { route } from '../lib/http.mjs'
import { portfolio } from '../lib/chain.mjs'
export default route('portfolio', ['wallet'], ({ wallet }) => portfolio(wallet))
