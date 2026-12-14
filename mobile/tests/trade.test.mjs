import test from 'node:test'
import assert from 'node:assert/strict'
import { TradeGate, current, validAmount, validQuote, settlement } from '../src/tradeGuard.ts'

const intent = { side: 'buy', symbol: 'AAPLx', wallet: 'test', amount: '1.00' }
const estimate = {
  side: 'buy',
  symbol: 'AAPLx',
  wallet: 'test',
  inputSymbol: 'USDC',
  outputSymbol: 'AAPLx',
  inputAmount: '1',
  outputAmount: '0.00000012',
  minOutputAmount: '0.00000011',
  feeBps: 10,
  slippageBps: 50,
  feeSymbol: 'USDC',
  expiresAt: 30000,
}
const review = {
  ...estimate,
  transaction: 'AQ==',
  ticket: 'fixture.' + 'a'.repeat(43),
  networkFeeLamports: '5000',
  rentFeeLamports: '0',
  priceImpact: 0.1,
}

test('estimate never signs, stale or mismatched orders fail closed', () => {
  assert(validQuote(estimate, intent, false, 1000))
  assert(validQuote(review, intent, true, 1000))
  assert(!validQuote(estimate, intent, true, 1000))
  assert(!validQuote(review, intent, false, 1000))
  for (const patch of [
    { wallet: 'switched' },
    { side: 'sell' },
    { symbol: 'SPYx' },
    { inputAmount: '1.000001' },
    { minOutputAmount: '0.00000013' },
    { expiresAt: 1000 },
    { feeBps: 99 },
    { priceImpact: -4 },
    { slippageBps: 51 },
    { networkFeeLamports: '1005001' },
    { ticket: '' },
  ])
    assert(!validQuote({ ...review, ...patch }, intent, true, 1000))
  assert(!current(review, 'test', 'solana:devnet', 1000))
  assert(!current(review, 'test', 'solana:mainnet', 30000))
})

test('exact decimal input survives precision boundaries', () => {
  assert(validAmount('9007199254740993.000001', 'USDC'))
  assert(validAmount('0.00000001', 'AAPLx'))
  for (const amount of ['0', '-1', '1e4', '0.0000001', '1,1', ' 3', 'NaN', '1.']) assert(!validAmount(amount, 'USDC'))
})

test('duplicate taps, account changes and cancellation invalidate asynchronous attempts', () => {
  const gate = new TradeGate()
  const first = gate.begin()
  assert(gate.active(first))
  assert.equal(gate.begin(), undefined)
  gate.invalidate()
  assert(!gate.active(first))
  assert.equal(gate.begin(), undefined)
  gate.finish()
  const second = gate.begin()
  assert(gate.active(second))
  assert(!gate.active(first))
  gate.finish()
  assert(!gate.active(second))
})

test('timeout, missing signature or unexpected status cannot unlock a pending transaction', () => {
  for (const raw of [null, {}, { signature: 'other', status: 'confirmed' }, { signature: 'sig', status: 'success' }])
    assert.equal(settlement(raw, 'sig'), 'unknown')
  for (const status of ['confirmed', 'failed']) assert.equal(settlement({ signature: 'sig', status }, 'sig'), status)
})
