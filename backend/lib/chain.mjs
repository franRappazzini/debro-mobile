import { PublicKey } from '@solana/web3.js'
import { assets } from './catalog.mjs'
import { fail, readJson } from './http.mjs'
export { assets }

const clock = 'SysvarC1ock11111111111111111111111111111111'
const associated = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
const max = 0xffffffffffffffffn
const ensure = truth => { if (!truth) fail(502, 'Unverified account data') }

const mainnetHash = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
let checkedUntil = 0
export async function rpc(method, params = []) {
  if (process.env.SOLANA_RPC_URL && method !== 'getGenesisHash' && Date.now() >= checkedUntil) {
    ensure(await rpc('getGenesisHash') === mainnetHash)
    checkedUntil = Date.now() + 60000
  }
  const url = new URL(process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com')
  ensure(url.protocol === 'https:')
  const response = await readJson(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  }, 2_000_000)
  ensure(response?.id === 1 && response.jsonrpc === '2.0' && !response.error && 'result' in response)
  return response.result
}

// The Token-2022 multiplier is an IEEE-754 double. Recover its exact ratio
// before doing any arithmetic with atoms, including values over 2^53.
function ratio(scale) {
  ensure(typeof scale === 'string' && scale.length <= 40 && /^\d+(\.\d+)?(e[+-]?\d+)?$/i.test(scale))
  const bytes = Buffer.alloc(8)
  bytes.writeDoubleBE(Number(scale))
  const bits = bytes.readBigUInt64BE()
  const exponent = bits >> 52n
  ensure(exponent > 0n && exponent < 2047n)
  const significand = (1n << 52n) + (bits & ((1n << 52n) - 1n))
  return exponent > 1075n ? [significand << (exponent - 1075n), 1n] : [significand, 1n << (1075n - exponent)]
}

function raw(value) {
  ensure(typeof value === 'string' && /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= max)
  return BigInt(value)
}

export function toAtoms(amount, decimals, multiplier) {
  const [n,d] = ratio(multiplier)
  if (![6,8,9].includes(decimals) || typeof amount !== 'string' ||
    !/^(0|[1-9]\d{0,19})(\.\d{1,9})?$/.test(amount)) fail(400, 'Invalid amount')
  const [units, fraction = ''] = amount.split('.')
  if (fraction.length > decimals) fail(400, 'Unsupported precision')
  const value = BigInt(units + fraction.padEnd(decimals, '0')) * d / n
  if (value === 0n || value > max) fail(400, 'Amount out of range')
  return String(value)
}

export function toAmount(atoms, decimals, multiplier) {
  const [n,d] = ratio(multiplier)
  ensure([6,8,9].includes(decimals))
  const digits = String(raw(atoms) * n / d).padStart(decimals + 1, '0')
  return (digits.slice(0, -decimals) + '.' + digits.slice(-decimals)).replace(/\.?0+$/, '')
}

export function scaleFor(mint, asset, seconds, expires) {
  const info = mint?.data?.parsed?.info
  ensure(mint?.owner === asset.program && mint.executable === false && mint.data.parsed.type === 'mint' &&
    info.isInitialized === true && info.decimals === asset.decimals)
  if (asset.symbol === 'USDC') {
    ensure((mint.data.space ?? mint.space) === 82 && info.extensions === undefined)
    return {multiplier: '1', expires}
  }
  const extensions = info.extensions
  const allowed = ['metadataPointer', 'permanentDelegate', 'defaultAccountState', 'scaledUiAmountConfig',
    'pausableConfig', 'confidentialTransferMint', 'transferHook', 'tokenMetadata']
  ensure(Array.isArray(extensions) && extensions.length <= allowed.length &&
    extensions.every(e => allowed.includes(e.extension) && e.state && typeof e.state === 'object') &&
    new Set(extensions.map(e => e.extension)).size === extensions.length)
  const config = extensions.find(e => e.extension === 'scaledUiAmountConfig')?.state
  const paused = extensions.find(e => e.extension === 'pausableConfig')?.state.paused
  ensure(paused === false && Number.isSafeInteger(config?.newMultiplierEffectiveTimestamp))
  const activation = config.newMultiplierEffectiveTimestamp
  ratio(config.multiplier)
  ratio(config.newMultiplier)
  if (seconds >= activation) return {multiplier: config.newMultiplier, expires}
  return {multiplier: config.multiplier, expires: Math.min(expires, activation * 1000)}
}

export function walletKey(wallet) {
  if (typeof wallet !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) fail(400, 'Invalid wallet')
  try {
    const key = new PublicKey(wallet)
    if (key.toBase58() === wallet) return key
  } catch { /* Reject malformed keys without echoing the input. */ }
  fail(400, 'Invalid wallet')
}

// Transfer restrictions do not erase holdings. A guard on owner-signed CPIs
// affects the input, and incoming memo requirements affect the output.
function permissions(token, mint, isUsdc) {
  if (!token) {
    const defaults = mint.data.parsed.info.extensions?.find(e => e.extension === 'defaultAccountState')
    return { canSpend:false, canReceive:!defaults || defaults.state.accountState === 'initialized' }
  }
  const info = token.data.parsed.info
  const extensions = info.extensions ?? []
  const locked = { canSpend:false, canReceive:false }
  if (info.state !== 'initialized' || !Array.isArray(extensions) || extensions.length > 8 ||
      (isUsdc && extensions.length) || (!extensions.length && (token.data.space ?? token.space ?? 165) !== 165) ||
      new Set(extensions.map(e => e?.extension)).size !== extensions.length) return locked
  let canSpend = true
  let canReceive = true
  for (const item of extensions) {
    const state = item?.state
    switch (item?.extension) {
      case 'immutableOwner':
      case 'pausableAccount':
        break
      case 'transferHookAccount':
        if (state?.transferring !== false) return locked
        break
      case 'cpiGuard':
        canSpend = state?.lockCpi === false
        break
      case 'memoTransfer':
        canReceive &&= state?.requireIncomingTransferMemos === false
        break
      case 'confidentialTransferAccount':
        canReceive &&= state?.allowNonConfidentialCredits === true
        break
      default:
        return locked
    }
  }
  return { canSpend, canReceive }
}

export async function portfolio(wallet) {
  const owner = walletKey(wallet)
  const atas = assets.map(({program, mint}) => PublicKey.findProgramAddressSync([
    owner.toBuffer(), new PublicKey(program).toBuffer(), new PublicKey(mint).toBuffer()
  ], associated)[0].toBase58())
  const addresses = [clock, wallet, ...assets.map(a => a.mint), ...atas]
  const snapshot = await rpc('getMultipleAccounts', [addresses, {encoding:'jsonParsed', commitment:'confirmed'}])
  ensure(Array.isArray(snapshot?.value) && snapshot.value.length === addresses.length)
  const [sys, native, ...accounts] = snapshot.value
  const info = sys.data.parsed.info
  const updatedAt = Date.now()
  const seconds = info.unixTimestamp
  ensure(sys.owner === 'Sysvar1111111111111111111111111111111111111' && sys.executable === false &&
    sys.data.parsed.type === 'clock' && Number.isSafeInteger(seconds) && Number.isSafeInteger(info.slot) && info.slot > 0 &&
    snapshot.context.slot === info.slot && seconds * 1000 <= updatedAt + 5000 && seconds * 1000 > updatedAt - 60000)
  let validUntil = Math.min(updatedAt + 30000, seconds * 1000 + 60000)
  const balances = assets.map((asset, index) => {
    const {symbol, decimals, mint, program} = asset
    const identity = {symbol, ata:atas[index], mint, program, decimals}
    const token = accounts[assets.length + index]
    let atoms = null
    try {
      if (token === null) atoms = '0'
      else {
        const data = token.data.parsed.info
        ensure(token.owner === program && token.executable === false && token.data.parsed.type === 'account' &&
          data.owner === wallet && data.mint === mint && data.tokenAmount.decimals === decimals &&
          ['initialized', 'frozen'].includes(data.state))
        atoms = String(raw(data.tokenAmount.amount))
      }
      const {multiplier, expires} = scaleFor(accounts[index], asset, seconds, validUntil)
      ensure(expires > updatedAt)
      validUntil = expires
      const {canSpend, canReceive} = permissions(token, accounts[index], symbol === 'USDC')
      const spendableAtoms = canSpend ? atoms : '0'
      return {...identity, atoms, spendableAtoms, canReceive, amount:toAmount(atoms, decimals, multiplier), multiplier}
    } catch {
      return {...identity, atoms, spendableAtoms:'0', canReceive:false, amount:null, multiplier:null}
    }
  })
  const lamports = native === null ? 0 : native.lamports
  ensure(Number.isSafeInteger(lamports) && lamports >= 0)
  const atoms = String(lamports)
  const spendableAtoms = native?.owner === '11111111111111111111111111111111' &&
    native.executable === false && native.space === 0 ? atoms : '0'
  balances.push({symbol:'SOL', decimals:9, atoms, amount:toAmount(atoms, 9, '1'), multiplier:'1', spendableAtoms})
  return {wallet, balances, updatedAt, validUntil, slot:info.slot}
}
