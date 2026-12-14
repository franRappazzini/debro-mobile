// Manual smoke test. Generates an ephemeral public address, never requests signing.
import assert from 'node:assert/strict'
import { Keypair } from '@solana/web3.js'
import { portfolio, assets, rpc } from '../lib/chain.mjs'
import { markets, history } from '../lib/markets.mjs'

const checks = [
  async function balances() {
    assert.equal(await rpc('getGenesisHash'), '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
    const {balances, slot, validUntil} = await portfolio(Keypair.generate().publicKey.toBase58())
    assert.equal(balances.length, assets.length + 1)
    assert.ok(validUntil > Date.now())
    for (const {symbol, multiplier, amount} of balances) {
      assert.ok(multiplier && amount === '0')
      console.log(slot, symbol, 'scale', multiplier, 'empty wallet verified')
    }
  },
  async function prices() {
    const {assets} = await markets()
    for (const {symbol, price, updatedAt} of assets) {
      assert.ok(price > 0 && updatedAt)
      console.log(symbol, 'price returned at', new Date(updatedAt).toISOString())
    }
  },
  async function chart() {
    const {prices} = await history({ symbol: 'AAPLx', days: '7' })
    assert.ok(prices.length > 1)
    console.log('AAPLx week', prices.length, 'points')
  }
]
for (const check of checks) {
  try { await check() }
  catch (e) {
    console.error(check.name, 'failed', e.status || e.name)
    process.exitCode = 1
  }
}
