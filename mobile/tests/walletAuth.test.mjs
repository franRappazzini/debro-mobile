import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ed25519 } from '@noble/curves/ed25519.js'
import { getAddressDecoder, getBase64Decoder } from '@solana/kit'
import { compatibleWalletSession, signWalletMessage, verifySignedMessage, walletErrorDetail, WalletSignInError } from '../src/walletAuth.ts'
const walletAddress = getAddressDecoder().decode(ed25519.getPublicKey(randomBytes(32)))
const external = {
  type: 'wallet',
  chain_type: 'solana',
  address: walletAddress,
  wallet_client: 'unknown',
  wallet_client_type: 'unknown',
  connector_type: 'unknown',
}
test('wallet errors keep an enum code and a message without addresses', () => {
  const error = new Error(`Session not established for ${walletAddress}`)
  error.name = 'SolanaMobileWalletAdapterProtocolError'
  error.code = -1
  const detail = walletErrorDetail(error)
  assert.equal(detail.name, 'SolanaMobileWalletAdapterProtocolError')
  assert.equal(detail.code, '-1')
  assert.ok(detail.message.includes('<address>'))
  assert.ok(!detail.message.includes(walletAddress))
  assert.deepEqual(walletErrorDetail('not an error'), { name: 'Unknown' })
})
test('only external Solana wallet sessions are compatible with wallet sign-in', () => {
  assert.equal(compatibleWalletSession([external]), true)
  assert.equal(
    compatibleWalletSession([{ type: 'email', address: 'owner@example.com' }, external]),
    true,
  )
  assert.equal(
    compatibleWalletSession([
      {
        type: 'wallet',
        chain_type: 'solana',
        address: walletAddress,
        wallet_client: 'privy',
        wallet_client_type: 'privy',
        connector_type: 'embedded',
      },
    ]),
    false,
  )
  assert.equal(compatibleWalletSession([{ type: 'email', address: 'owner@example.com' }]), false)
  assert.equal(compatibleWalletSession(null), false)
  assert.equal(compatibleWalletSession([{ ...external, address: 'invalid' }]), false)
})

const message = new TextEncoder().encode('app.debro.finance wants you to sign in with your Solana account:\nExample')
const keypair = ed25519.keygen ? ed25519.keygen() : null
const secret = keypair?.secretKey ?? ed25519.utils.randomSecretKey()
const publicKey = keypair?.publicKey ?? ed25519.getPublicKey(secret)
const wallet = getAddressDecoder().decode(publicKey)
const signature = ed25519.sign(message, secret)

test('accepts the MWA signed payload in either order and a bare signature', () => {
  const tail = new Uint8Array([...message, ...signature])
  const head = new Uint8Array([...signature, ...message])
  assert.deepEqual(verifySignedMessage(tail, message, wallet), signature)
  assert.deepEqual(verifySignedMessage(head, message, wallet), signature)
  assert.deepEqual(verifySignedMessage(signature, message, wallet), signature)
})

test('rejects a different message, wallet, truncated or padded payload', () => {
  const other = new TextEncoder().encode('app.debro.finance wants you to sign in with your Solana account:\nOther')
  const payload = new Uint8Array([...message, ...signature])
  assert.equal(verifySignedMessage(payload, other, wallet), null)
  assert.equal(verifySignedMessage(payload, message, wallet.slice(0, -1) + 'x'), null)
  assert.equal(verifySignedMessage(payload.slice(0, -1), message, wallet), null)
  assert.equal(verifySignedMessage(new Uint8Array([...payload, 0]), message, wallet), null)
  assert.equal(verifySignedMessage(new Uint8Array(), message, wallet), null)
  const tampered = payload.slice()
  tampered[0] ^= 1
  assert.equal(verifySignedMessage(tampered, message, wallet), null)
  assert.equal(verifySignedMessage(payload, message, 'not-an-address'), null)
})

function harness(overrides = {}) {
  const secret = ed25519.utils.randomSecretKey()
  const publicKey = ed25519.getPublicKey(secret)
  const address = getAddressDecoder().decode(publicKey)
  const mwaAddress = getBase64Decoder().decode(publicKey)
  const text = 'app.debro.finance wants you to sign in with your Solana account:\n' + address
  const bytes = new TextEncoder().encode(text)
  const sessions = []
  const persisted = []
  let switched = false
  const wallet = {
    authorize: async (params) => {
      if (overrides.staleToken && params.auth_token) {
        const error = new Error('stale')
        error.name = 'SolanaMobileWalletAdapterProtocolError'
        error.code = -1
        throw error
      }
      return {
        accounts: [{ address: switched ? getBase64Decoder().decode(ed25519.getPublicKey(randomBytes(32))) : mwaAddress }],
        auth_token: 'auth',
      }
    },
    signMessages: async ({ payloads }) => ({
      signed_payloads: [
        Buffer.concat([Buffer.from(ed25519.sign(payloads[0], secret)), Buffer.from(payloads[0])]).toString('base64'),
      ],
    }),
  }
  const input = {
    transact: async (callback) => {
      sessions.push(1)
      if (overrides.hang) return new Promise(() => {})
      if (sessions.length === 2) switched = !!overrides.switchAccount
      await callback(wallet)
    },
    identity: { name: 'DeBro', uri: 'https://app.debro.finance' },
    chain: 'solana:mainnet',
    authToken: () => (overrides.staleToken ? 'stale' : undefined),
    selected: () => undefined,
    persist: async (auth) => {
      persisted.push(auth)
    },
    ...(overrides.timeoutMs ? { timeoutMs: overrides.timeoutMs } : {}),
  }
  return { input, sessions, persisted, makeMessage: async () => text, address }
}

test('wallet sign-in always pins a fresh authorization before requesting a signature', async () => {
  const { input, sessions, persisted, makeMessage, address } = harness()
  const result = await signWalletMessage(input, makeMessage)
  assert.equal(sessions.length, 2)
  assert.equal(persisted.length, 2)
  assert.equal(result.address, address)
  assert.ok(result.signature.length === 64)
})

test('a stale authorization token is retried once without it', async () => {
  const { input, makeMessage } = harness({ staleToken: true })
  assert.ok((await signWalletMessage(input, makeMessage)).signature.length === 64)
})

test('an account switch between sessions fails closed', async () => {
  const { input, makeMessage } = harness({ switchAccount: true })
  await assert.rejects(signWalletMessage(input, makeMessage), (error) => {
    assert.ok(error instanceof WalletSignInError)
    assert.match(error.message, /account changed/)
    return true
  })
})

test('a wallet that never responds is bounded by the session timeout', async () => {
  const { input, makeMessage } = harness({ hang: true, timeoutMs: 20 })
  await assert.rejects(signWalletMessage(input, makeMessage), /did not respond in time/)
})
