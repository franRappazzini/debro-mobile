import test from 'node:test'
import assert from 'node:assert/strict'
import { compatibleMarketValuation } from '../src/valuation.ts'
const position = {
  asset: { id: 'stock', mint: 'mint', verification: 'verified' },
  rawAmount: '200',
  baseAmount: '2',
  uiAmount: '4',
  multiplier: 2,
  decimals: 2,
}
const market = {
  assetId: 'stock',
  mint: 'mint',
  network: 'solana-mainnet',
  priceScope: 'individual_xstock',
  priceFreshness: 'fresh',
  indicativePriceUsd: '10',
  statisticsFreshness: 'fresh',
  statisticsRetrievedAt: 100,
  onchainValuation: { rawSupply: '10000', normalizedSupply: '100', priceUsd: '10', fdvUsd: '1000' },
}
test('scaled valuations require exact mint and consistent supply and use base units', () => {
  assert.equal(compatibleMarketValuation(position, market)?.value, 20)
  assert.equal(compatibleMarketValuation(position, market)?.price, 5)
  assert.equal(compatibleMarketValuation(position, { ...market, mint: 'other' }), null)
  assert.equal(
    compatibleMarketValuation(position, { ...market, onchainValuation: { ...market.onchainValuation, fdvUsd: '100' } }),
    null,
  )
  assert.equal(compatibleMarketValuation(position, { ...market, onchainValuation: undefined }), null)
})
