import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ed25519 } from '@noble/curves/ed25519.js'
import { getAddressDecoder } from '@solana/kit'
import { compatibleWalletSession, verifySignedMessage } from '../src/walletAuth.ts'
const walletAddress = getAddressDecoder().decode(ed25519.getPublicKey(randomBytes(32)))
const external = {
  type: 'wallet',
  chain_type: 'solana',
  address: walletAddress,
  wallet_client: 'unknown',
  wallet_client_type: 'unknown',
  connector_type: 'unknown',
}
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
