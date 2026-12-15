import {
  address,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Encoder,
  getBase64Decoder,
  getTransactionDecoder,
  getTransactionEncoder,
} from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { ed25519 } from '@noble/curves/ed25519.js'

export class WalletNotice extends Error {}

export function decodeUnsigned(transaction: string, wallet: string) {
  if (transaction.length > 1644 || !/^[A-Za-z0-9+/]+={0,2}$/.test(transaction))
    throw new WalletNotice('Invalid transaction format. Request a new review.')
  const bytes = getBase64Encoder().encode(transaction)
  // This adapter handles v0 packets with only the connected account as signer.
  if (
    bytes.length > 1232 ||
    bytes[0] !== 1 ||
    bytes[65] !== 128 ||
    bytes[66] !== 1 ||
    bytes[67] !== 0 ||
    bytes.slice(1, 65).some((b) => b !== 0)
  )
    throw new WalletNotice('Unsupported transaction or signer.')
  const tx = getTransactionDecoder().decode(bytes)
  if (
    Object.keys(tx.signatures).length !== 1 ||
    Object.keys(tx.signatures)[0] !== wallet ||
    getBase64Decoder().decode(getTransactionEncoder().encode(tx)) !== transaction
  )
    throw new WalletNotice('Cannot verify the transaction signer.')
  return tx
}

// No RPC submission here. Only the original, reviewed message may leave this boundary.
export async function signVerified(
  transaction: string,
  wallet: string,
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions'],
) {
  const unsigned = decodeUnsigned(transaction, wallet)
  const signed = await signTransactions(unsigned).catch(() => {
    throw new WalletNotice('Wallet cancelled or sign-only approval unavailable. No submission made.')
  })
  const signature = signed?.signatures?.[address(wallet)]
  if (!signature || Object.keys(signed.signatures).length !== 1)
    throw new WalletNotice('Wallet did not return the requested signature.')
  const wire = getTransactionEncoder().encode(signed)
  const original = getBase64Encoder().encode(transaction)
  if (
    wire[0] !== 1 ||
    wire.length !== original.length ||
    wire.slice(65).some((byte, index) => byte !== original[index + 65]) ||
    !ed25519.verify(
      new Uint8Array(signature),
      new Uint8Array(wire.slice(65)),
      new Uint8Array(getAddressEncoder().encode(address(wallet))),
    )
  )
    throw new WalletNotice('Wallet changed the transaction or returned an invalid signature.')
  return { signedTransaction: getBase64Decoder().decode(wire), signature: getBase58Decoder().decode(signature) }
}

// Embedded providers may co-sign a sponsored packet. Only our slot may change.
export async function signManaged(
  packet: {
    transaction: string
    messageCommitment: string
    expected: { signers: string[]; feePayer: string; recentBlockhash: string }
  },
  wallet: string,
  sign: (wire: Uint8Array) => Promise<Uint8Array>,
) {
  const raw = new Uint8Array(getBase64Encoder().encode(packet.transaction))
  const count = raw[0],
    start = 1 + count * 64
  if (raw.length > 1232 || count < 1 || count > 8 || raw[start] !== 128 || raw[start + 1] !== count) throw Error()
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
    throw Error()
  const message = raw.slice(start)
  const digest = await crypto.subtle.digest('SHA-256', message)
  if (Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== packet.messageCommitment)
    throw Error()
  const signed = await sign(raw.slice())
  if (
    signed.length !== raw.length ||
    signed.some((b, i) => (i < offset || i >= offset + 64) && b !== raw[i]) ||
    !ed25519.verify(
      signed.slice(offset, offset + 64),
      message,
      new Uint8Array(getAddressEncoder().encode(address(wallet))),
    )
  )
    throw Error()
  return getBase64Decoder().decode(signed)
}
