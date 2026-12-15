import { test } from 'node:test'
import assert from 'node:assert/strict'
import list from '../src/catalog.json' with { type: 'json' }
import { association, positions, profit, indicative, platform } from '../src/platform.ts'
const { mint, symbol } = list[0]
test('no wallet alone, expired session, mismatched identity or devnet association', async () => {
  assert.throws(() => platform('', new AbortController().signal))
  const get = async (path) =>
    path === 'auth/session'
      ? { user: { id: 'user' }, expiresAt: 10 }
      : { network: 'mainnet', associatedWallets: [mint] }
  assert.deepEqual((await association(get, 'user', () => 1)).wallets, [mint])
  await assert.rejects(association(get, 'other', () => 1))
  await assert.rejects(association(get, 'user', () => 10000))
  await assert.rejects(
    association(
      async (p) => ({ ...(await get(p)), network: 'devnet' }),
      'user',
      () => 1,
    ),
  )
})
test('positions reject another wallet and preserve exact strings', async () => {
  const get = async () => ({
    cluster: 'mainnet',
    walletCount: 1,
    associatedWallets: [mint],
    positionsStatus: 'fresh',
    fetchedAt: 1,
    positions: [{ asset: { mint }, decimals: 8, uiAmount: '10000000000.00000001' }],
  })
  assert.equal((await positions(get, mint)).rows[0].amount, '10000000000.00000001')
  await assert.rejects(positions(get, list[1].mint))
})
test('P&L distinguishes zero from missing, rejects unknown mints', async () => {
  const row = { network: 'solana', mint, decimals: 8, realizedPnlUsd: '0', averageBuyPriceUsd: null }
  const get = async () => ({ tokens: [row], retrievedAt: 123, complete: false })
  assert.deepEqual((await profit(get, mint)).rows[0], { symbol, realized: '0', unrealized: null, average: null })
  row.mint = 'invalid'
  await assert.rejects(profit(get, mint))
})
test('individual platform prices require matching mint and freshness', async () => {
  const row = {
    network: 'solana-mainnet',
    assetId: symbol.toLowerCase(),
    mint,
    priceScope: 'individual_xstock',
    priceFreshness: 'fresh',
    priceRetrievedAt: 123,
    indicativePriceUsd: '1.01',
  }
  const get = async () => ({ assets: [row] })
  assert.equal((await indicative(get, symbol)).price, '1.01')
  row.mint = list[1].mint
  await assert.rejects(indicative(get, symbol))
})
