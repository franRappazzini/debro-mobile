// Public mainnet quotes in raw atoms only. No taker, signature or submission.
import assert from 'node:assert/strict'
import { quote } from '../lib/trade.mjs'
import { assets } from '../lib/catalog.mjs'
const [cash, apple] = ['USDC', 'AAPLx'].map(s => assets.find(a => a.symbol === s))
for (const [input, output, amount] of [[cash, apple, '10000000'], [apple, cash, '1000000']]) {
  const o = await quote(input.mint, output.mint, amount)
  assert.equal(o.transaction, null)
  assert.equal(o.taker, null)
  assert.equal(o.inputMint, input.mint)
  assert.equal(o.outputMint, output.mint)
  assert.equal(o.inAmount, amount)
  assert.equal(o.swapMode, 'ExactIn')
  assert.equal(o.router, 'metis')
  assert(BigInt(o.outAmount) >= BigInt(o.otherAmountThreshold) && BigInt(o.otherAmountThreshold) > 0n)
  console.log(new Date().toISOString(), input.symbol, amount, '→', output.symbol, o.outAmount, 'min', o.otherAmountThreshold,
    'fee bps', o.feeBps, 'slippage bps', o.slippageBps)
  await new Promise(resolve => setTimeout(resolve, 1100))
}
