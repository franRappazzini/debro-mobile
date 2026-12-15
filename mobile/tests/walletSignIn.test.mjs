import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ed25519 } from '@noble/curves/ed25519.js'
import { getAddressDecoder, getBase64Decoder, getBase64Encoder } from '@solana/kit'
import { signWalletMessage, WalletSignInError } from '../src/walletAuth.ts'

function wallet() {
  const secret = randomBytes(32)
  const publicKey = ed25519.getPublicKey(secret)
  return {
    secret,
    address: getAddressDecoder().decode(publicKey),
    addressBase64: getBase64Decoder().decode(publicKey),
  }
}
const first = wallet()
const second = wallet()

function mwa(accounts, sign) {
  const calls = []
  return {
    calls,
    authorize: async (params) => {
      calls.push(params)
      if (params.auth_token === 'stale')
        throw Object.assign(new Error('authorization failed'), {
          name: 'SolanaMobileWalletAdapterProtocolError',
          code: -1,
        })
      return { accounts: accounts.map((a) => ({ address: a.addressBase64, label: 'test' })), auth_token: 'fresh' }
    },
    signMessages: async ({ addresses, payloads }) => {
      assert.equal(addresses.length, 1)
      const signer = accounts.find((a) => a.addressBase64 === addresses[0])
      assert.ok(signer)
      // The proxy receives raw message bytes and encodes them for the wallet.
      assert.ok(payloads[0] instanceof Uint8Array)
      const message = payloads[0]
      const signature = sign ? sign(message) : ed25519.sign(message, signer.secret)
      return { signed_payloads: [getBase64Decoder().decode(new Uint8Array([...message, ...signature]))] }
    },
  }
}

function input(walletClient, extra = {}) {
  let persisted
  return {
    get persisted() {
      return persisted
    },
    value: {
      transact: async (callback) => callback(walletClient),
      identity: { name: 'DeBro', uri: 'https://debro-mobile-api.vercel.app' },
      chain: 'solana:mainnet',
      authToken: () => undefined,
      selected: () => undefined,
      persist: async (auth) => {
        persisted = auth
      },
      ...extra,
    },
  }
}

test('one MWA session authorizes, generates and signs for the pinned account', async () => {
  const client = mwa([first])
  const run = input(client)
  const result = await signWalletMessage(run.value, async (wallet) => {
    assert.equal(wallet, first.address)
    return 'app.debro.finance wants you to sign in'
  })
  assert.equal(result.address, first.address)
  assert.equal(result.message, 'app.debro.finance wants you to sign in')
  assert.equal(result.signature.length, 64)
  assert.equal(run.persisted.authToken, 'fresh')
  assert.equal(run.persisted.selectedAccount.address, first.address)
})

test('a stale auth token is retried without it, other failures are not', async () => {
  const client = mwa([first])
  const run = input(client, { authToken: () => 'stale' })
  await signWalletMessage(run.value, async () => 'message')
  // Two sessions, each retried once without the stale token.
  assert.equal(client.calls.length, 4)
  assert.equal(client.calls[0].auth_token, 'stale')
  assert.equal(client.calls[1].auth_token, undefined)
  assert.equal(client.calls[2].auth_token, 'stale')
  assert.equal(client.calls[3].auth_token, undefined)

  const denied = mwa([first])
  denied.authorize = async () => {
    throw Object.assign(new Error('declined'), { name: 'SolanaMobileWalletAdapterProtocolError', code: 1 })
  }
  await assert.rejects(signWalletMessage(input(denied, { authToken: () => 'stale' }).value, async () => 'message'))
})

test('the previously selected account stays pinned when the wallet lists several', async () => {
  const client = mwa([first, second])
  const run = input(client, { selected: () => second })
  const result = await signWalletMessage(run.value, async (wallet) => {
    assert.equal(wallet, second.address)
    return 'message'
  })
  assert.equal(result.address, second.address)
})

test('the signed payload is accepted as base64 or decoded bytes', async () => {
  const run = input(mwa([first]))
  await signWalletMessage(run.value, async () => 'message')
  const raw = mwa([first])
  raw.signMessages = async ({ payloads }) => {
    const message = payloads[0]
    return [new Uint8Array([...message, ...ed25519.sign(message, first.secret)])]
  }
  const decoded = await signWalletMessage(input(raw).value, async () => 'message')
  assert.equal(decoded.signature.length, 64)
})

test('an invalid or missing wallet signature fails closed', async () => {
  const wrong = mwa([first], () => ed25519.sign(new TextEncoder().encode('other'), first.secret))
  await assert.rejects(
    signWalletMessage(input(wrong).value, async () => 'message'),
    WalletSignInError,
  )
  const missing = mwa([first])
  missing.signMessages = async () => ({ signed_payloads: [] })
  await assert.rejects(
    signWalletMessage(input(missing).value, async () => 'message'),
    WalletSignInError,
  )
  const noAccounts = mwa([first])
  noAccounts.authorize = async () => ({ accounts: [], auth_token: 'fresh' })
  await assert.rejects(
    signWalletMessage(input(noAccounts).value, async () => 'message'),
    WalletSignInError,
  )
})
