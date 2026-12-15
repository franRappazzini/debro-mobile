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
