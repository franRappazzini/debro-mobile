import { route } from '../lib/http.mjs'
export default route('health', [], () => ({ok: true, service: 'debro-mobile', network: 'mainnet-beta'}))
