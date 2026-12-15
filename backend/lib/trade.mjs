// https://developers.jup.ag/docs/swap/order-and-execute
import { createHmac, timingSafeEqual } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import bs58 from 'bs58'
import { assets, equities } from './catalog.mjs'
import { portfolio, rpc, toAtoms, toAmount, walletKey } from './chain.mjs'
import { limit, readJson } from './http.mjs'
import { TradeError, check, atoms, packet, inspect } from './trade-wire.mjs'

const endpoint = 'https://api.jup.ag/swap/v2/'
const commitment = 'confirmed'
const slippageBps = 50
const cash = assets.find(a => a.symbol === 'USDC')
const headers = () => process.env.JUPITER_API_KEY ? { 'x-api-key': process.env.JUPITER_API_KEY } : {}

function secret() {
  const key = process.env.ORDER_TICKET_SECRET
  check(key && key.length >= 32, 'Trading is not configured.', 503)
  return key
}

function mac(payload) {
  return createHmac('sha256', secret()).update('debro:mainnet:order:v1:').update(payload).digest('base64url')
}

export function seal(terms) {
  const payload = Buffer.from(JSON.stringify(terms)).toString('base64url')
  return payload + '.' + mac(payload)
}

export function open(ticket, wallet) {
  check(typeof ticket === 'string' && ticket.length <= 3000 && /^[\w-]+\.[\w-]{43}$/.test(ticket))
  const [payload, proof] = ticket.split('.')
  check(timingSafeEqual(Buffer.from(mac(payload)), Buffer.from(proof)), 'Invalid review.')
  const terms = JSON.parse(Buffer.from(payload, 'base64url'))
  check(terms.wallet === wallet, 'Wallet changed. Request a new quote.')
  check(terms.expiresAt > Date.now(), 'Review expired. Request a new quote.')
  return terms
}

export async function quote(inputMint, outputMint, amount, taker) {
  const params = new URLSearchParams({ inputMint, outputMint, amount, slippageBps,
    excludeRouters: 'jupiterz,dflow,okx', ...(taker ? { taker } : {}) })
  try {
    return await readJson(endpoint + 'order?' + params, { headers: headers() }, 65536)
  } catch (e) {
    if (e.status === 429) throw e
    throw new TradeError('Jupiter route unavailable. Try a different amount.', 502)
  }
}

function validateQuote(o, input, output, amount) {
  check(o && !o.error && !o.errorMessage && !o.errorCode && !o.referralAccount && !o.referralFee &&
    !o.receiver && !o.payer && (o.transactionVersion === undefined || o.transactionVersion === 0) &&
    o.router === 'metis' && o.inputMint === input.mint && o.outputMint === output.mint &&
    o.swapMode === 'ExactIn' && o.slippageBps === slippageBps && o.inAmount === amount &&
    Array.isArray(o.routePlan) && o.routePlan.length)
  const out = atoms(o.outAmount)
  const floor = atoms(o.otherAmountThreshold)
  check(floor > 0n && floor <= out && floor >= out * BigInt(10000 - slippageBps) / 10000n)
  check(Number.isInteger(o.feeBps) && o.feeBps >= 0 && o.feeBps <= 50 && o.feeMint === cash.mint)
}

export function validateOrder(o, wallet, input, output, amount) {
  validateQuote(o, input, output, amount)
  check(o.transaction && !o.errorCode, 'No funded route available. Check SOL and token balances.')
  check(o.taker === wallet && o.gasless === false && o.signatureFeePayer === wallet)
  check(Number.isFinite(o.priceImpact) && Math.abs(o.priceImpact) <= 3, 'Unverified or excessive price impact.')
  check(typeof o.requestId === 'string' && /^[\w-]{1,128}$/.test(o.requestId) &&
    typeof o.lastValidBlockHeight === 'string' && /^[1-9]\d{0,14}$/.test(o.lastValidBlockHeight))
  check(o.platformFee?.feeMint === o.feeMint && o.platformFee.feeBps === o.feeBps)
  for (const name of ['signature', 'prioritization', 'rent']) {
    const value = o[name + 'FeeLamports']
    check(Number.isSafeInteger(value) && value >= 0 && (!value || o[name + 'FeePayer'] === wallet))
  }
  check(o.signatureFeeLamports === 5000 && o.prioritizationFeeLamports <= 1000000 && o.rentFeeLamports <= 5000000,
    'Network fee or rent exceeds the safety limit.')
  return o.signatureFeeLamports + o.prioritizationFeeLamports
}

function legs(snapshot, symbol, side, amount) {
  const asset = equities.find(a => a.symbol === symbol)
  check(asset && ['buy', 'sell'].includes(side) && typeof amount === 'string' && amount.length <= 32, 'Invalid order.')
  const balance = sym => snapshot.balances.find(b => b.symbol === sym)
  const leg = a => {
    const row = balance(a.symbol)
    check(row?.multiplier && row.ata && snapshot.validUntil > Date.now(), 'Verified token scale unavailable.')
    return { ...a, ...row }
  }
  const [input, output] = (side === 'buy' ? [cash, asset] : [asset, cash]).map(leg)
  let debit
  try {
    debit = toAtoms(amount, input.decimals, input.multiplier)
  } catch {
    throw new TradeError('Invalid precision or amount.')
  }
  return {input, output, debit}
}

function validateIntent(wallet, symbol, side, amount) {
  let key
  try {
    key = walletKey(wallet)
  } catch {
    throw new TradeError('Invalid wallet.')
  }
  check(PublicKey.isOnCurve(key.toBytes()) && equities.some(a => a.symbol === symbol) &&
    ['buy', 'sell'].includes(side) && typeof amount === 'string' && /^(0|[1-9]\d{0,19})(\.\d{1,8})?$/.test(amount) &&
    /[1-9]/.test(amount) && (side === 'sell' || (amount.split('.')[1]?.length ?? 0) <= 6), 'Invalid wallet or order.')
}

export async function estimate({wallet, symbol, side, amount}) {
  validateIntent(wallet, symbol, side, amount)
  const snapshot = await portfolio(wallet)
  const {input, output, debit} = legs(snapshot, symbol, side, amount)
  const o = await quote(input.mint, output.mint, debit)
  validateQuote(o, input, output, debit)
  check(o.taker === null && o.transaction === null &&
    snapshot.validUntil > Date.now(), 'No current estimate available.')
  return {wallet, symbol, side, inputSymbol:input.symbol, outputSymbol:output.symbol,
    inputAmount:toAmount(debit,input.decimals,input.multiplier),
    outputAmount:toAmount(o.outAmount,output.decimals,output.multiplier),
    minOutputAmount:toAmount(o.otherAmountThreshold,output.decimals,output.multiplier),
    feeBps:o.feeBps, feeSymbol:cash.symbol, slippageBps, expiresAt:snapshot.validUntil}
}

function funds(snapshot, symbol, side, amount) {
  const {input, output, debit} = legs(snapshot, symbol, side, amount)
  const balance = sym => snapshot.balances.find(b => b.symbol === sym)
  check(output.canReceive === true, 'Your receiving account cannot accept this token.')
  check(atoms(debit) > 0n && atoms(input.spendableAtoms) >= atoms(debit), 'Insufficient spendable token balance.')
  return { input, output, debit, sol: atoms(balance('SOL').spendableAtoms) }
}

export async function order({ wallet, symbol, side, amount }) {
  secret()
  validateIntent(wallet, symbol, side, amount)
  const snapshot = await portfolio(wallet)
  const { input, output, debit, sol } = funds(snapshot, symbol, side, amount)
  const o = await quote(input.mint, output.mint, debit, wallet)
  const fee = validateOrder(o, wallet, input, output, debit)
  const cost = fee + o.rentFeeLamports
  check(sol >= BigInt(cost), 'Insufficient SOL for fees and rent.')
  const { hash, msg } = packet(o.transaction, wallet)
  const [sim, height] = await Promise.all([
    rpc('simulateTransaction', [o.transaction, { encoding: 'base64', commitment, minContextSlot: snapshot.slot, sigVerify: false, innerInstructions: true }]),
    rpc('getBlockHeight', [{ commitment }])
  ])
  check(Number.isSafeInteger(sim.context?.slot) && sim.context.slot >= snapshot.slot)
  const floor = inspect(msg, sim.value, o, input, output)
  check(Number.isSafeInteger(height) && height > 0)
  const expiresAt = Math.min(snapshot.validUntil, Date.now() + 25000,
    Date.now() + (Number(o.lastValidBlockHeight) - height - 8) * 300)
  check(expiresAt > Date.now() + 5000, 'Quote expired. Request a fresh quote.')
  const ticket = seal({ wallet, hash, slot: sim.context.slot, symbol, side, amount, debit, cost, expiresAt,
    scales: [input.multiplier, output.multiplier], requestId: o.requestId, lastValidBlockHeight: o.lastValidBlockHeight })
  const display = (leg, raw) => toAmount(raw, leg.decimals, leg.multiplier)
  return { wallet, symbol, side, inputSymbol: input.symbol, outputSymbol: output.symbol,
    inputAmount: display(input, debit), outputAmount: display(output, o.outAmount),
    minOutputAmount: display(output, floor), priceImpact: o.priceImpact,
    slippageBps, feeBps: o.feeBps, feeSymbol: cash.symbol, networkFeeLamports: String(fee),
    rentFeeLamports: String(o.rentFeeLamports), expiresAt, transaction: o.transaction, ticket }
}

export async function status({ signature }, call = rpc) {
  check(typeof signature === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) &&
    bs58.decode(signature).length === 64, 'Invalid signature.')
  const { value } = await call('getSignatureStatuses', [[signature], { searchTransactionHistory: true }])
  const row = Array.isArray(value) && value.length === 1 ? value[0] : null
  const failed = typeof row?.err === 'string' ? row.err.length > 0 :
    row?.err && typeof row.err === 'object' && !Array.isArray(row.err) && Object.keys(row.err).length === 1
  const confirmed = ['confirmed', 'finalized'].includes(row?.confirmationStatus)
  return { signature, status: confirmed && row.err === null ? 'confirmed' : confirmed && failed ? 'failed' : 'unknown' }
}

const sent = new Map()
export async function submit(terms, signedTransaction, signature, send = readJson, lookup = status) {
  const now = Date.now()
  for (const [sig, expiry] of sent) if (expiry <= now) sent.delete(sig)
  const uncertain = { signature, status: 'unknown' }
  if (sent.has(signature)) return uncertain
  check(terms.expiresAt > now && sent.size < 4096, 'Review expired or service busy.')
  // Instances share no storage. Cross-instance replays can only forward the same
  // signed bytes and blockhash, which Solana deduplicates by signature.
  sent.set(signature, terms.expiresAt)
  try {
    await send(endpoint + 'execute', {
      method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedTransaction, requestId: terms.requestId, lastValidBlockHeight: terms.lastValidBlockHeight })
    }, 65536)
  } catch {
    // A timeout, rejection or malformed reply is not proof of non-submission.
  }
  try {
    return await lookup({ signature })
  } catch {
    return uncertain
  }
}

export async function execute({ wallet, ticket, signedTransaction }) {
  const terms = open(ticket, wallet)
  const { signature } = packet(signedTransaction, wallet, terms.hash)
  if (sent.has(signature)) return { signature, status: 'unknown' }
  const [snapshot, height] = await Promise.all([portfolio(wallet), rpc('getBlockHeight', [{ commitment, minContextSlot: terms.slot }])])
  check(snapshot.slot >= terms.slot, 'Wallet data is stale. Request a fresh quote.')
  const { input, output, debit, sol } = funds(snapshot, terms.symbol, terms.side, terms.amount)
  check(terms.scales[0] === input.multiplier && terms.scales[1] === output.multiplier &&
    debit === terms.debit && sol >= BigInt(terms.cost), 'Wallet balance or token scale changed.')
  check(Number.isSafeInteger(height) && height > 0 && height + 4 < Number(terms.lastValidBlockHeight), 'Blockhash expired.')
  return submit(terms, signedTransaction, signature)
}

export function post(name, handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    let result
    try {
      check(req.method === 'POST', 'POST required.', 405)
      limit(req, name, 12)
      check(/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']) && !req.url.includes('?') &&
        Number(req.headers['content-length'] ?? 0) <= 8192, 'Invalid request.')
      const body = req.body
      check(body && typeof body === 'object' && !Array.isArray(body) && Buffer.byteLength(JSON.stringify(body)) <= 8192,
        'Expected a JSON object.')
      const fields = name === 'execute' ? ['wallet', 'ticket', 'signedTransaction'] : ['wallet', 'symbol', 'side', 'amount']
      check(Object.keys(body).length === fields.length && fields.every(k => Object.hasOwn(body, k) &&
        typeof body[k] === 'string'), 'Invalid request.')
      result = await handler(body)
    } catch (err) {
      const code = err.status === 429 ? 429 : err instanceof TradeError ? err.status : 502
      if (code === 429) res.setHeader('Retry-After', '60')
      const error = code === 429 ? 'Rate limited. Try again in one minute.' :
        err instanceof TradeError ? err.message : 'Unable to verify the swap. Please refresh.'
      return res.status(code).json({ error, submitted: false })
    }
    return res.status(200).json(result)
  }
}
