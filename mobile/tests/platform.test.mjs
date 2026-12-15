import { test } from 'node:test'
import assert from 'node:assert/strict'
import list from '../src/catalog.json' with { type: 'json' }
import { association, positions, profit, indicative, platform, assetHistory } from '../src/platform.ts'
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

test('native chart history validates asset identity, range and bounded points', async () => {
  const asset = { symbol, mint }
  const assetId = symbol.toLowerCase()
  const now = 1_800_000_000_000
  const response = () => ({
    network: 'solana-mainnet',
    assetId,
    symbol,
    mint,
    days: 7,
    source: 'CoinGecko',
    retrievedAt: now,
    prices: [
      [now - 86_400_000, 12.5],
      [now - 60_000, 13.25],
    ],
  })
  const expected = [
    [now - 86_400_000, 12.5],
    [now - 60_000, 13.25],
  ]
  const get = async (path) => {
    assert.equal(path, `assets/history?asset=${assetId}&days=7`)
    return response()
  }
  assert.deepEqual(await assetHistory(get, asset, 7, () => now), expected)
  for (const days of [0, 2, 31, 7.5]) await assert.rejects(assetHistory(get, asset, days, () => now))
  for (const patch of [
    { network: 'devnet' },
    { assetId: 'other' },
    { symbol: 'OTHER' },
    { mint: list[1].mint },
    { days: 1 },
    { source: 'Other' },
    { retrievedAt: 0 },
    { retrievedAt: now + 120_000 },
    { prices: [[now - 60_000, 13.25]] },
    {
      prices: [
        [now, 13.25],
        [now, 13.5],
      ],
    },
    {
      prices: [
        [now - 120_000, 0],
        [now, 13.5],
      ],
    },
    {
      prices: [
        [now - 120_000, 1],
        [now + 120_000, 2],
      ],
    },
    {
      prices: [
        [now - 10 * 86_400_000, 1],
        [now, 2],
      ],
    },
    { prices: Array.from({ length: 1001 }, (_, i) => [now - (1001 - i) * 1000, i + 1]) },
  ]) {
    const getInvalid = async () => ({ ...response(), ...patch })
    await assert.rejects(
      assetHistory(getInvalid, asset, 7, () => now),
      JSON.stringify(patch),
    )
  }
})
