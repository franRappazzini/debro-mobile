import {
  address,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
} from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { ed25519 } from '@noble/curves/ed25519.js'

export class WalletNotice extends Error {}

type SignTransactions = ReturnType<typeof useMobileWallet>['signTransactions']

// The installed wallet SDK declares a bare payload return, but MWA answers
// with `{ signed_payloads }` and the Kit-backed proxy may return decoded
// Transaction objects instead. Always call it with an array and accept every
// documented shape; the caller re-verifies the transaction bytes afterwards.
export function signedPayloads(result: unknown): unknown[] {
  if (Array.isArray(result)) return result
  if (result && typeof result === 'object' && Array.isArray((result as { signed_payloads?: unknown }).signed_payloads))
    return (result as { signed_payloads: unknown[] }).signed_payloads
  if (result && typeof result === 'object' && 'messageBytes' in result && 'signatures' in result) return [result]
  throw new WalletNotice('Wallet returned no signed payload. No submission made.')
}

export function signedTransactionBytes(value: unknown) {
  const raw =
    value && typeof value === 'object' && 'signedTransaction' in value
      ? (value as { signedTransaction?: unknown }).signedTransaction
      : value
  if (raw instanceof Uint8Array) {
    if (raw.length <= 1232) return raw
  } else if (typeof raw === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    const bytes = getBase64Encoder().encode(raw)
    if (bytes.length <= 1232 && getBase64Decoder().decode(bytes) === raw) return new Uint8Array(bytes)
  }
  throw new WalletNotice('Wallet returned no signed transaction. Nothing was submitted.')
}

// External build wallets may append safety instructions (for example
// Lighthouse assertions), so the returned message may legitimately differ from
// the reviewed one. Normalize the complete packet and require a valid wallet
// signature over what was actually returned, with no unexpected co-signer;
// the backend's authorizeExternalPacket re-verifies permitted modifications,
// account permissions and effects before it can broadcast.
function walletSignedPacket(bytes: Uint8Array, wallet: string, original?: Uint8Array) {
  if (bytes.length > 1232) throw new WalletNotice('Wallet returned an oversized transaction.')
  const packet = getTransactionDecoder().decode(bytes)
  if (getBase64Decoder().decode(getTransactionEncoder().encode(packet)) !== getBase64Decoder().decode(bytes))
    throw new WalletNotice('Wallet returned a malformed transaction.')
  const prior = original ? getTransactionDecoder().decode(original).signatures : undefined
  const signature = packet.signatures[address(wallet)]
  const unexpected = Object.entries(packet.signatures).some(([key, value]) => {
    if (key === wallet) return false
    const now = value ? new Uint8Array(value) : new Uint8Array()
    if (!now.some(Boolean)) return false
    const before = prior?.[address(key)]
    return !before || now.some((byte, index) => byte !== new Uint8Array(before)[index])
  })
  if (
    !signature ||
    unexpected ||
    !ed25519.verify(
      new Uint8Array(signature),
      new Uint8Array(packet.messageBytes),
      new Uint8Array(getAddressEncoder().encode(address(wallet))),
    )
  )
    throw new WalletNotice('Wallet returned an invalid signature. Nothing was submitted.')
  return packet
}

function alreadyDecoded(value: object) {
  const tx = value as { messageBytes?: unknown; signatures?: unknown }
  return (
    ArrayBuffer.isView(tx.messageBytes) &&
    !!tx.signatures &&
    typeof tx.signatures === 'object' &&
    Object.values(tx.signatures as Record<string, unknown>).every(ArrayBuffer.isView)
  )
}

export function decodeSignedTransaction(value: unknown) {
  if (value && typeof value === 'object' && alreadyDecoded(value))
    return value as ReturnType<ReturnType<typeof getTransactionDecoder>['decode']>
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
    throw new WalletNotice('Wallet returned an invalid signed transaction.')
  const bytes = getBase64Encoder().encode(value)
  if (bytes.length > 1232) throw new WalletNotice('Wallet returned an oversized transaction.')
  const tx = getTransactionDecoder().decode(bytes)
  if (getBase64Decoder().decode(getTransactionEncoder().encode(tx)) !== value)
    throw new WalletNotice('Wallet returned a malformed transaction.')
  return tx
}

export function decodeUnsigned(transaction: string, wallet: string) {
  if (transaction.length > 1644 || !/^[A-Za-z0-9+/]+={0,2}$/.test(transaction))
    throw new WalletNotice('Invalid transaction format. Request a new review.')
  const bytes = getBase64Encoder().encode(transaction)
  // Version 0 message, only zeroed signature slots in the reviewed packet.
  if (bytes.length > 1232 || bytes[0] < 1 || bytes[0] > 8)
    throw new WalletNotice('Unsupported transaction or signer.')
  const header = 1 + bytes[0] * 64
  if (bytes[header] !== 128 || bytes[header + 1] !== bytes[0])
    throw new WalletNotice('Unsupported transaction or signer.')
  if (bytes.slice(1, header).some(Boolean)) throw new WalletNotice('Transaction was already signed.')
  const tx = getTransactionDecoder().decode(bytes)
  if (
    !Object.keys(tx.signatures).includes(wallet) ||
    getBase64Decoder().decode(getTransactionEncoder().encode(tx)) !== transaction
  )
    throw new WalletNotice('Cannot verify the transaction signer.')
  return tx
}

// No RPC submission here. In managed mode only the original, reviewed message
// may leave this boundary; in build mode the complete wallet packet is
// forwarded for server-side authorization.
export async function signVerified(
  transaction: string,
  wallet: string,
  signTransactions: SignTransactions,
  executionMode: 'managed' | 'build' = 'managed',
) {
  const unsigned = decodeUnsigned(transaction, wallet)
  let signed
  try {
    // Array input keeps the raw MWA result reachable; see signedPayloads.
    signed = decodeSignedTransaction(signedPayloads(await signTransactions([unsigned]))[0])
  } catch (error) {
    if (error instanceof WalletNotice) throw error
    throw new WalletNotice('Wallet cancelled or sign-only approval unavailable. No submission made.')
  }
  const original = getBase64Encoder().encode(transaction)
  const wire = getTransactionEncoder().encode(signed)
  const keys = Object.keys(unsigned.signatures)
  const slot = keys.indexOf(wallet)
  const header = 1 + keys.length * 64
  const signature = signed.signatures[address(wallet)]
  if (executionMode === 'build') {
    const packet = walletSignedPacket(new Uint8Array(wire), wallet, new Uint8Array(original))
    const approved = packet.signatures[address(wallet)]!
    return {
      signedTransaction: getBase64Decoder().decode(getTransactionEncoder().encode(packet)),
      signature: getBase58Decoder().decode(approved),
    }
  }
  if (
    !signature ||
    Object.keys(signed.signatures).length !== keys.length ||
    wire.length !== original.length ||
    wire[0] !== original[0] ||
    wire.slice(header).some((byte, index) => byte !== original[header + index]) ||
    keys.some((_, index) => {
      if (index === slot) return false
      const at = 1 + index * 64
      return wire.slice(at, at + 64).some((byte, offset) => byte !== original[at + offset])
    }) ||
    !ed25519.verify(
      new Uint8Array(signature),
      new Uint8Array(unsigned.messageBytes),
      new Uint8Array(getAddressEncoder().encode(address(wallet))),
    )
  )
    throw new WalletNotice('Wallet changed the transaction or returned an invalid signature.')
  return { signedTransaction: getBase64Decoder().decode(wire), signature: getBase58Decoder().decode(signature) }
}

// Embedded providers may co-sign a sponsored packet. Only our slot may change.
// In build mode the external wallet's complete packet is normalized and
// forwarded; the backend authorizes it before dispatch.
export async function signManaged(
  packet: {
    transaction: string
    messageCommitment: string
    expected: { signers: string[]; feePayer: string; recentBlockhash: string }
  },
  wallet: string,
  sign: (wire: Uint8Array) => Promise<Uint8Array>,
  executionMode: 'managed' | 'build' = 'managed',
) {
  const raw = new Uint8Array(getBase64Encoder().encode(packet.transaction))
  const count = raw[0],
    start = 1 + count * 64
  if (raw.length > 1232 || count < 1 || count > 8 || raw[start] !== 128 || raw[start + 1] !== count)
    throw new WalletNotice('Signing packet is malformed. Request a new review.')
  const tx = getTransactionDecoder().decode(raw)
  const keys = Object.keys(tx.signatures)
  const slot = keys.indexOf(wallet)
  const offset = 1 + slot * 64
  if (
    slot < 0 ||
    keys.length !== count ||
    keys[0] !== packet.expected.feePayer ||
    JSON.stringify(keys) !== JSON.stringify(packet.expected.signers) ||
    raw.slice(offset, offset + 64).some(Boolean) ||
    getBase64Decoder().decode(getTransactionEncoder().encode(tx)) !== packet.transaction
  )
    throw new WalletNotice('Signing packet does not match this account. Request a new review.')
  const message = raw.slice(start)
  const digest = await crypto.subtle.digest('SHA-256', message)
  if (Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== packet.messageCommitment)
    throw new WalletNotice('Signing packet changed after review. Nothing was submitted.')
  const signed = await sign(raw.slice())
  if (executionMode === 'build') {
    const packet = walletSignedPacket(signed, wallet, raw)
    return getBase64Decoder().decode(getTransactionEncoder().encode(packet))
  }
  if (
    signed.length !== raw.length ||
    signed.some((b, i) => (i < offset || i >= offset + 64) && b !== raw[i])
  )
    throw new WalletNotice('Wallet changed the signing packet. Nothing was submitted.')
  if (
    !ed25519.verify(
      signed.slice(offset, offset + 64),
      message,
      new Uint8Array(getAddressEncoder().encode(address(wallet))),
    )
  )
    throw new WalletNotice('Wallet returned an invalid signature. Nothing was submitted.')
  return getBase64Decoder().decode(signed)
}
