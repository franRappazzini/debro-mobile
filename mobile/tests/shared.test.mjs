import test from 'node:test'
import assert from 'node:assert/strict'
import { association, platform, historyPage, units, marketRows } from '../src/platform.ts'
import { estimate, bindReview } from '../src/managed.ts'
import catalog from '../src/catalog.json' with { type: 'json' }
import { signManaged } from '../src/tradeSigning.ts'
import { ed25519 } from '@noble/curves/ed25519.js'
import { getBase58Decoder } from '@solana/kit'
import { createHash, randomBytes } from 'node:crypto'
const asset = catalog[20],
  assetId = asset.symbol.toLowerCase()
const scope = 'a'.repeat(64)
test('session mismatch fails closed and private requests use the verified scope without cookies', async (t) => {
  const get = async (path) =>
    path === 'auth/session'
      ? { user: { id: 'one' }, scope, expiresAt: Date.now() }
      : { network: 'mainnet', sessionScope: 'other', associatedWallets: [asset.mint] }
  await assert.rejects(association(get, 'one'))
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['X-DeBro-Session-Scope'], scope)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    return Response.json({ network: 'mainnet', trades: [], nextCursor: null })
  })
  assert.deepEqual(await historyPage(platform('test', new AbortController().signal, scope), asset.mint), {
    next: null,
    rows: [],
  })
})
test('shared market coverage beyond guest catalog, exact balances, missing values', async () => {
  const row = {
    assetId,
    mint: asset.mint,
    network: 'solana-mainnet',
    priceScope: 'individual_xstock',
    priceFreshness: 'fresh',
    indicativePriceUsd: '13.50',
  }
  const rows = await marketRows(async () => ({
    assets: [row, { ...row, mint: catalog[1].mint }, { ...row, priceFreshness: 'stale' }],
  }))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].symbol, asset.symbol)
  assert.equal(units('12345678901234567890', 9), '12345678901.23456789')
  assert.equal(units(undefined, 6), null)
})
test('shared buy keeps USDC exact and sell delegates scaled input to server, rejects expired evidence', async () => {
  for (const direction of ['buy', 'sell']) {
    const buy = direction === 'buy',
      cash = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    const amount = buy ? '9007199254.740993' : '0.00000001'
    const row = { unit: 'xstock', scaledUi: amount },
      usd = { unit: 'native-usdc', unscaled: amount }
    const get = async (path) => {
      assert.ok(path.endsWith(buy ? 'inputAtoms=9007199254740993' : 'inputQuantity=' + amount))
      return {
        assetId,
        direction,
        network: 'solana-mainnet',
        inputAtoms: '9007199254740993',
        requestedInputQuantity: amount,
        inputMint: buy ? cash : asset.mint,
        outputMint: buy ? asset.mint : cash,
        slippageBps: 50,
        displayFreshUntil: new Date(5000).toISOString(),
        displayAmounts: {
          scaledUiEvidence: { verifiedUntil: new Date(3000).toISOString() },
          input: buy ? usd : row,
          output: buy ? row : usd,
          minimumOutput: buy ? row : usd,
        },
      }
    }
    assert.equal((await estimate(get, asset, direction, amount, () => 1)).expires, 3000)
    await assert.rejects(estimate(get, asset, direction, amount, () => 3000))
  }
})
test('review cannot cross wallets, keys, expiry or execution modes', () => {
  const i = { wallet: asset.mint, assetId, mint: asset.mint, key: 'b'.repeat(32), direction: 'buy', amount: '1' }
  const r = {
    ...i,
    operationId: '00000000-0000-0000-0000-000000000000',
    managed: true,
    canConfirm: true,
    commitment: scope,
    walletKind: 'external',
    presentedAt: 10,
    slippageBps: 50,
    requestedSlippageBps: 50,
    providerEconomics: { executionMode: 'build', networkFeeLamports: '5000', rentFeeLamports: '0' },
    requestInputAtoms: '1000000',
    terms: {
      inputAtoms: '1000000',
      outputAtoms: '2',
      minimumOutputAtoms: '1',
      expiresAt: 100,
      display: { input: '1', output: '0.02', minimum: '0.01' },
    },
  }
  assert.equal(bindReview(r, i, 11).input, '1')
  for (const change of [
    { wallet: 'other' },
    { key: 'new' },
    { walletKind: 'embedded' },
    { canConfirm: false },
    { slippageBps: 51 },
  ])
    assert.throws(() => bindReview({ ...r, ...change }, i, 11))
  assert.throws(() => bindReview(r, i, 100))
})
test('disposable offline message verifies original wire and rejects modified bytes or wrong digest', async () => {
  const secret = randomBytes(32),
    pub = ed25519.getPublicKey(secret),
    wallet = getBase58Decoder().decode(pub)
  const message = Buffer.concat([Buffer.from([128, 1, 0, 0, 1]), pub, Buffer.alloc(32), Buffer.from([0, 0])])
  const packet = {
    transaction: Buffer.concat([Buffer.from([1]), Buffer.alloc(64), message]).toString('base64'),
    expected: { signers: [wallet], feePayer: wallet },
    messageCommitment: createHash('sha256').update(message).digest('hex'),
  }
  const sign = async (bytes) => {
    bytes.set(ed25519.sign(message, secret), 1)
    return bytes
  }
  assert.ok(await signManaged(packet, wallet, sign))
  await assert.rejects(
    signManaged(packet, wallet, async (bytes) => {
      bytes[70] ^= 1
      return sign(bytes)
    }),
  )
  await assert.rejects(signManaged({ ...packet, messageCommitment: scope }, wallet, sign))
  // A wallet-added safety instruction changes the message; build mode forwards
  // it for server authorization while the default managed path stays strict.
  const changed = Buffer.from(message)
  changed[40] ^= 1
  const appended = Buffer.concat([Buffer.from([1]), ed25519.sign(changed, secret), changed])
  assert.equal(await signManaged(packet, wallet, async () => appended, 'build'), appended.toString('base64'))
  await assert.rejects(signManaged(packet, wallet, async () => appended))
})
