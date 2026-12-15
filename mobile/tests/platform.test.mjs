import { test } from 'node:test'
import assert from 'node:assert/strict'
import list from '../src/catalog.json' with { type: 'json' }
import { association, positions, profit, indicative, platform, assetHistory, historyPage, PlatformError } from '../src/platform.ts'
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
    positions: [
      {
        asset: { mint },
        decimals: 8,
        uiAmount: '10000000000.00000001',
        rawAmount: '1000000000000000001',
        multiplier: 1,
      },
    ],
  })
  const result = await positions(get, mint)
  assert.equal(result.rows[0].amount, '10000000000.00000001')
  assert.equal(result.rows[0].rawAtoms, '1000000000000000001')
  assert.equal(result.rows[0].multiplier, 1)
  await assert.rejects(positions(get, list[1].mint))
})
test('an expired position is skipped without hiding other balances', async () => {
  const base = {
    cluster: 'mainnet',
    walletCount: 1,
    associatedWallets: [mint],
    positionsStatus: 'fresh',
    fetchedAt: 1,
  }
  const live = { asset: { mint }, decimals: 8, uiAmount: '2', rawAmount: '200000000', multiplier: 1 }
  const get = async () => ({
    ...base,
    positions: [{ ...live, quantityValidUntil: Date.now() - 1 }, live],
  })
  const result = await positions(get, mint)
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0].amount, '2')
  // A malformed row still fails closed rather than being skipped.
  await assert.rejects(positions(async () => ({ ...base, positions: [{ ...live, decimals: 6 }] }), mint))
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

test('history rows expose only a well-formed explorer signature and time', async () => {
  const signature = '5' + 'a'.repeat(87)
  const row = (extra = {}) => ({
    id: 'trade-1',
    asset: { mint },
    side: 'buy',
    quantity: '1.5',
    blockTimeMs: 1_800_000_000_000,
    investment: { usdc: '-12.34', signature },
    ...extra,
  })
  const get = async () => ({ network: 'mainnet', trades: [row()], nextCursor: 'cursor-2' })
  const page = await historyPage(get, mint)
  assert.equal(page.next, 'cursor-2')
  assert.deepEqual(page.rows[0], {
    id: 'trade-1',
    symbol,
    side: 'buy',
    quantity: '1.5',
    cash: '-12.34',
    at: 1_800_000_000_000,
    signature,
  })
  for (const [extra, expectedSignature, expectedAt] of [
    [{ investment: { usdc: '-12.34', signature: 'not a signature' } }, null, 1_800_000_000_000],
    [{ investment: { usdc: '-12.34', signature: null } }, null, 1_800_000_000_000],
    [{ blockTimeMs: 0 }, signature, null],
    [{ blockTimeMs: 1.5 }, signature, null],
    [{ blockTimeMs: null }, signature, null],
  ]) {
    const [result] = (await historyPage(async () => ({ network: 'mainnet', trades: [row(extra)] }), mint)).rows
    assert.equal(result.signature, expectedSignature)
    assert.equal(result.at, expectedAt)
  }
  await assert.rejects(historyPage(async () => ({ network: 'devnet', trades: [] }), mint))
  await assert.rejects(
    historyPage(async () => ({ network: 'mainnet', trades: Array.from({ length: 16 }, () => row()) }), mint),
  )
})

test('API failures keep a sanitized code, reason and message without the token', async () => {
  const original = globalThis.fetch
  const token = 'secret.privy.token'
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        error: 'order_unavailable',
        reason: 'policy_slippage',
        message: 'Slippage limit exceeded.',
        diagnostic: { code: 'policy_slippage', metadata: { actual: 51 } },
      }),
      { status: 422 },
    )
  try {
    const get = platform(token, new AbortController().signal)
    const error = await get('auth/session').catch((e) => e)
    assert(error instanceof PlatformError)
    assert.equal(error.status, 422)
    assert.equal(error.code, 'order_unavailable')
    assert.equal(error.reason, 'policy_slippage')
    assert.equal(error.diagnostic, 'policy_slippage')
    assert.equal(error.detail, 'Slippage limit exceeded.')
    assert(!JSON.stringify({ ...error, message: error.message }).includes(token))
    assert(!('body' in error))
  } finally {
    globalThis.fetch = original
  }
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: 'review_unavailable', diagnostic: { code: '<script>' } }), { status: 422 })
  try {
    const error = await platform('token', new AbortController().signal)('auth/session').catch((e) => e)
    assert(error instanceof PlatformError)
    assert.equal(error.diagnostic, '')
  } finally {
    globalThis.fetch = original
  }
})
