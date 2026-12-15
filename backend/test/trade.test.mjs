import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { PublicKey, Keypair, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import bs58 from 'bs58'
import { seal, open, submit, status, quote, validateOrder, post } from '../lib/trade.mjs'
import { packet, inspect } from '../lib/trade-wire.mjs'
import { assets } from '../lib/catalog.mjs'

const address = () => Keypair.generate().publicKey.toBase58()
const input = { ...assets.at(-1), ata: address() }
const output = { ...assets[0], ata: address() }
const signer = Keypair.generate()
const wallet = signer.publicKey.toBase58()
const terms = { wallet, requestId: 'fixture', expiresAt: Date.now() + 25000, lastValidBlockHeight: '123' }
const o = { ...terms, inputMint: input.mint, outputMint: output.mint, inAmount: '10000',
  outAmount: '20000', otherAmountThreshold: '19900', slippageBps: 50, feeBps: 10,
  feeMint: input.mint, platformFee: { feeBps: 10, feeMint: input.mint }, signatureFeePayer: wallet,
  signatureFeeLamports: 5000, prioritizationFeeLamports: 0, rentFeeLamports: 0,
  swapMode: 'ExactIn', priceImpact: 0.1, gasless: false, taker: wallet, router: 'metis', routePlan: [{}], transaction: 'fixture' }

test('order checks taker, mints, amount, slippage, floor, fee, gas, expiry and route', () => {
  const validate = patch => validateOrder({ ...o, ...patch }, wallet, input, output, '10000')
  assert.equal(validate({}), 5000)
  for (const patch of [{ taker: address() }, { inputMint: output.mint }, { outputMint: address() },
    { inAmount: '9999' }, { slippageBps: 51 }, { otherAmountThreshold: '19899' }, { feeBps: 200 },
    { gasless: true }, { lastValidBlockHeight: null }, { transaction: '' }, { routePlan: [] }, { priceImpact: -10 }]) {
    assert.throws(() => validate(patch))
  }
})

test('review ticket rejects tampering, expiry and switched accounts', () => {
  process.env.ORDER_TICKET_SECRET = randomBytes(32).toString('hex')
  const token = seal(terms)
  assert.deepEqual(open(token, wallet), terms)
  assert.throws(() => open(token, address()), /Wallet changed/)
  assert.throws(() => open('A' + token, wallet), /Invalid review/)
  assert.throws(() => open(seal({ ...terms, expiresAt: Date.now() }), wallet), /expired/)
})

test('offline disposable signer must return identical v0 message and valid signature', () => {
  const tx = new VersionedTransaction(new TransactionMessage({
    payerKey: signer.publicKey, recentBlockhash: address(), instructions: []
  }).compileToV0Message())
  const encode = () => Buffer.from(tx.serialize()).toString('base64')
  const { hash } = packet(encode(), wallet)
  assert.throws(() => packet(encode(), wallet, hash))
  tx.sign([signer])
  assert.equal(packet(encode(), wallet, hash).signature, bs58.encode(tx.signatures[0]))
  assert.throws(() => packet(encode(), address(), hash))
  tx.message.recentBlockhash = address()
  tx.sign([signer])
  assert.throws(() => packet(encode(), wallet, hash))
})

test('simulation requires exact debit, minimum output, fees and expected swap instruction', () => {
  const program = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
  const keys = [wallet, input.ata, output.ata, input.mint, output.mint, input.program, output.program,
    address(), 'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf', program]
  const data = Buffer.alloc(39)
  Buffer.from('bb64facc31c4af14', 'hex').copy(data)
  data.writeBigUInt64LE(10000n, 8)
  data.writeBigUInt64LE(20000n, 16)
  data.writeUInt16LE(50, 24)
  data.writeUInt16LE(10, 26)
  data.writeUInt32LE(1, 30)
  const ix = { data, programIdIndex: 9, accountKeyIndexes: keys.map((_,i) => i) }
  const msg = { staticAccountKeys: keys.map(k => new PublicKey(k)), compiledInstructions:[ix], addressTableLookups:[] }
  const row = (leg, amount) => ({ accountIndex: keys.indexOf(leg.ata), owner: wallet,
    mint: leg.mint, programId: leg.program, uiTokenAmount: { amount, decimals: leg.decimals } })
  const sim = { err: null, fee: 5000, preBalances: [100000], postBalances: [95000],
    preTokenBalances: [row(input,'10000'), row(output,'0')], postTokenBalances: [row(input,'0'), row(output,'19950')],
    innerInstructions: [{ index: 0, instructions: [
      {programId:input.program, parsed:{type:'transfer', info:{
        source:input.ata, destination:address(), authority:wallet, amount:'10000'
      }}},
      {programId:output.program, parsed:{type:'transferChecked', info:{
        source:address(), destination:output.ata, authority:address(), mint:output.mint,
        tokenAmount:{amount:'19950', decimals:output.decimals}
      }}}
    ] }] }
  const verify = patch => inspect(msg, { ...sim, ...patch }, o, input, output)
  assert.equal(verify({}), '19900')
  assert.throws(() => verify({ err: 'BlockhashNotFound' }))
  assert.throws(() => verify({ postBalances: [94999] }))
  assert.throws(() => verify({ postTokenBalances: [row(input,'1'), row(output,'19950')] }))
  assert.throws(() => verify({ postTokenBalances: [row(input,'0'), row(output,'19800')] }))
  const cpi = sim.innerInstructions[0].instructions
  const extra = {programId: input.program, parsed: {type:'approve', info:{source:input.ata}}}
  assert.throws(() => verify({ innerInstructions: [{ index: 0, instructions: [...cpi, extra] }] }))
  assert.throws(() => verify({ innerInstructions: [{ index: 0, instructions: [...cpi, cpi[0]] }] }))
  data.writeBigUInt64LE(10001n,8)
  assert.throws(() => verify({}))
})

test('execute sends original signed bytes only once, maps timeout and failed lookup to unknown', async () => {
  const signature = bs58.encode(randomBytes(64))
  let attempts = 0, sent
  const send = async (url, init) => {
    attempts++
    sent = {url, body: JSON.parse(init.body)}
    throw new Error('timeout')
  }
  const lookup = async () => { throw new Error('offline') }
  const run = () => submit(terms, 'signed', signature, send, lookup)
  const results = await Promise.all([run(), run()])
  assert.equal(attempts, 1)
  assert.deepEqual(sent, {url:'https://api.jup.ag/swap/v2/execute', body:{
    signedTransaction:'signed', requestId:'fixture', lastValidBlockHeight:'123' }})
  assert(results.every(r => r.status === 'unknown' && r.signature === signature))
})

test('only confirmed or finalized RPC evidence resolves an ambiguous transaction', async () => {
  const signature = bs58.encode(randomBytes(64))
  for (const [confirmationStatus, err, expected] of [['processed', null, 'unknown'], ['confirmed', null, 'confirmed'],
    ['finalized', {InstructionError: []}, 'failed'], ['confirmed', undefined, 'unknown']]) {
    const result = await status({ signature }, async () => ({ value: [{confirmationStatus, err}] }))
    assert.equal(result.status, expected)
  }
  await assert.rejects(status({ signature: 'bad' }))
})

test('upstream no route and rate limits stay sanitized and do not auto-retry', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => new Response('provider details', {status: ++calls === 1 ? 400 : 429}))
  const handler = post('order', () => quote(input.mint, output.mint, '10000'))
  for (const expected of [502,429]) {
    const response = { setHeader(){}, status(code){ this.code = code; return this }, json(body){ this.body = body } }
    await handler({ method:'POST', headers:{'content-type':'application/json'}, url:'/api/order', body:{wallet:input.mint,symbol:'AAPLx',side:'buy',amount:'1'} }, response)
    assert.equal(response.code, expected)
    assert.equal(response.body.submitted, false)
    assert(!response.body.error.includes('provider details'))
  }
  assert.equal(calls, 2)
})
