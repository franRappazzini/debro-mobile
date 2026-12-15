import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ed25519 } from '@noble/curves/ed25519.js'
import { getBase58Decoder, getTransactionDecoder } from '@solana/kit'
import { decodeSignedTransaction, signedTransactionBytes, signVerified, signedPayloads, WalletNotice } from '../src/tradeSigning.ts'

const secret = randomBytes(32)
const publicKey = ed25519.getPublicKey(secret)
const wallet = getBase58Decoder().decode(publicKey)
// A structurally valid v0 message: header, one static key, blockhash, no instructions.
const message = Uint8Array.from([128, 1, 0, 0, 1, ...publicKey, ...new Uint8Array(32), 0, 0])
const unsigned = Uint8Array.from([1, ...new Uint8Array(64), ...message])
const signature = ed25519.sign(message, secret)
const signed = Uint8Array.from([1, ...signature, ...message])
const base64 = (bytes) => Buffer.from(bytes).toString('base64')

test('MWA payload return shapes are validated, never trusted', () => {
  assert.deepEqual(signedPayloads({ signed_payloads: ['a'] }), ['a'])
  assert.deepEqual(signedPayloads(['a']), ['a'])
  for (const value of [undefined, null, {}, { signed_payloads: 'a' }, 1])
    assert.throws(() => signedPayloads(value), WalletNotice)
})

test('embedded provider results accept raw bytes and base64 strings only', () => {
  assert.deepEqual(signedTransactionBytes({ signedTransaction: signed }), signed)
  assert.deepEqual(signedTransactionBytes(signed), signed)
  assert.deepEqual(signedTransactionBytes({ signedTransaction: base64(signed) }), signed)
  assert.deepEqual(signedTransactionBytes(base64(signed)), signed)
  for (const value of [
    null,
    undefined,
    {},
    { signedTransaction: 'not base64!' },
    { signedTransaction: new Uint8Array(1233) },
    { signedTransaction: 1 },
  ])
    assert.throws(() => signedTransactionBytes(value), WalletNotice)
})

test('Phantom Lighthouse assertions are forwarded in build mode and stay strict in managed mode', async () => {
  // Mirrors debro-app PR #269: Phantom appends a Lighthouse account and two
  // 17-byte assertion instructions, growing the message by exactly 74 bytes.
  const blockhash = new Uint8Array(32)
  const lighthouse = new Uint8Array(32).fill(9)
  const assertion = [1, 1, 0, 17, ...new Uint8Array(17)]
  const phantomMessage = Uint8Array.from([
    128, 1, 0, 0, 2, ...publicKey, ...lighthouse,
    ...blockhash, 2, ...assertion, ...assertion, 0,
  ])
  assert.equal(phantomMessage.length - message.length, 74)
  const phantomSignature = ed25519.sign(phantomMessage, secret)
  const phantomSigned = Uint8Array.from([1, ...phantomSignature, ...phantomMessage])
  const phantomWallet = async () => ({ signed_payloads: [base64(phantomSigned)] })

  await assert.rejects(signVerified(base64(unsigned), wallet, phantomWallet), WalletNotice)
  const result = await signVerified(base64(unsigned), wallet, phantomWallet, 'build')
  assert.equal(result.signedTransaction, base64(phantomSigned))
  assert.equal(result.signature, getBase58Decoder().decode(phantomSignature))

  // Build mode still rejects a wallet slot that does not sign the returned message.
  await assert.rejects(
    signVerified(
      base64(unsigned),
      wallet,
      async () => ({ signed_payloads: [base64(Uint8Array.from([1, ...signature, ...phantomMessage]))] }),
      'build',
    ),
    WalletNotice,
  )
})

test('signed transactions round-trip exactly and reject malformed bytes', () => {
  const tx = decodeSignedTransaction(base64(signed))
  assert.deepEqual(tx.signatures[wallet], signature)
  for (const value of [undefined, 1, 'not base64!', base64(Uint8Array.from([1, ...signature.slice(0, 32)]))])
    assert.throws(() => decodeSignedTransaction(value))
})

test('external signing verifies the wallet slot and preserves the reviewed message', async () => {
  const signTransactions = async (transactions) => {
    assert.equal(transactions.length, 1)
    return { signed_payloads: [base64(signed)] }
  }
  const result = await signVerified(base64(unsigned), wallet, signTransactions)
  assert.equal(result.signedTransaction, base64(signed))
  assert.equal(result.signature, getBase58Decoder().decode(signature))

  // The Kit-backed proxy may hand back an already decoded Transaction.
  const decoded = getTransactionDecoder().decode(signed)
  assert.deepEqual(signedPayloads(decoded), [decoded])
  assert.equal((await signVerified(base64(unsigned), wallet, async () => [decoded])).signedTransaction, base64(signed))

  // The installed SDK's single-input path returns undefined; fail closed.
  await assert.rejects(
    signVerified(base64(unsigned), wallet, async () => undefined),
    WalletNotice,
  )
  // A wallet that alters the message or signs with another key is rejected.
  const changed = signed.slice()
  changed[changed.length - 1] ^= 1
  await assert.rejects(
    signVerified(base64(unsigned), wallet, async () => ({ signed_payloads: [base64(changed)] })),
    WalletNotice,
  )
  const other = ed25519.sign(message, randomBytes(32))
  await assert.rejects(
    signVerified(base64(unsigned), wallet, async () => ({
      signed_payloads: [base64(Uint8Array.from([1, ...other, ...message]))],
    })),
    WalletNotice,
  )
  await assert.rejects(
    signVerified(base64(unsigned), getBase58Decoder().decode(ed25519.getPublicKey(randomBytes(32))), signTransactions),
    WalletNotice,
  )
})
