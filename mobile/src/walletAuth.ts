import { address, getAddressCodec, getBase64Encoder, type Address } from '@solana/kit'
import { ed25519 } from '@noble/curves/ed25519.js'

function sameBytes(left: Uint8Array, right: Uint8Array) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

/**
 * MWA returns the signed payload, not the bare signature. The reference
 * implementation puts the message first and the 64-byte signature last; verify
 * the signature and message in either order so a wallet quirk cannot turn a
 * valid signature into a wrong SIWS submission. Returns the 64-byte signature,
 * or null when the payload does not prove ownership of the wallet.
 */
export function compatibleWalletSession(accounts: unknown) {
  if (!Array.isArray(accounts)) return false
  return accounts.some((value) => {
    const account = value as {
      type?: unknown
      chain_type?: unknown
      address?: unknown
      wallet_client?: unknown
      wallet_client_type?: unknown
      connector_type?: unknown
    } | null
    return (
      account?.type === 'wallet' &&
      account.chain_type === 'solana' &&
      typeof account.address === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(account.address) &&
      account.wallet_client !== 'privy' &&
      account.wallet_client_type !== 'privy' &&
      account.connector_type !== 'embedded'
    )
  })
}

export function verifySignedMessage(payload: Uint8Array, message: Uint8Array, wallet: string) {
  let key: Uint8Array
  try {
    key = new Uint8Array(getAddressCodec().encode(address(wallet)))
  } catch {
    return null
  }
  const valid = (signature: Uint8Array) => signature.length === 64 && ed25519.verify(signature, message, key)
  if (payload.length === 64) return valid(payload) ? payload : null
  if (payload.length !== message.length + 64) return null
  const tail = payload.slice(-64)
  if (valid(tail) && sameBytes(payload.slice(0, -64), message)) return tail
  const head = payload.slice(0, 64)
  if (valid(head) && sameBytes(payload.slice(64), message)) return head
  return null
}

export type AuthorizedAccount = { address: Address; addressBase64: string; label?: string }
// The raw MWA proxy exposed inside a transact() session.
export type RawWallet = {
  authorize(params: {
    identity: { name?: string; uri?: string; icon?: string }
    chain: string
    auth_token?: string
  }): Promise<{ accounts: readonly { address: string; label?: string }[]; auth_token: string }>
  signMessages(params: {
    addresses: string[]
    payloads: readonly (string | Uint8Array)[]
  }): Promise<{ signed_payloads: readonly string[] } | readonly Uint8Array[]>
}
export type WalletSignInInput = {
  transact: (callback: (wallet: RawWallet) => Promise<void>) => Promise<unknown>
  identity: { name?: string; uri?: string; icon?: string }
  chain: string
  authToken: () => string | undefined
  selected: () => { address: Address; addressBase64: string } | undefined
  persist: (auth: {
    accounts: AuthorizedAccount[]
    selectedAccount: AuthorizedAccount
    authToken: string
  }) => Promise<void>
  // Resolves once the app is foregrounded again; bounded by the caller.
  foreground?: () => Promise<void>
  timeoutMs?: number
}
export class WalletSignInError extends Error {}

// Only enum-like codes, the error class name and a message stripped of
// addresses are retained; raw MWA userInfo may carry wallet details.
export function walletErrorDetail(error: unknown) {
  if (!(error instanceof Error)) return { name: 'Unknown' }
  const name = /^[A-Za-z][A-Za-z0-9.]{0,60}$/.test(error.name) ? error.name : 'Error'
  const raw = (error as { code?: unknown }).code
  const code =
    typeof raw === 'number' && Number.isInteger(raw)
      ? String(raw)
      : typeof raw === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(raw)
        ? raw
        : undefined
  const message = error.message
    .replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return { name, ...(code ? { code } : {}), ...(message ? { message } : {}) }
}

function stage(name: string, detail: Record<string, string | number | boolean> = {}) {
  console.info(JSON.stringify({ event: 'wallet_auth_stage', stage: name, ...detail }))
}

const defaultTimeoutMs = 120000

async function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new WalletSignInError('Wallet did not respond in time. Reopen the wallet and try again.')),
          ms,
        )
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function authorizationFailed(error: unknown) {
  const value = error as { name?: unknown; code?: unknown } | null
  return value?.name === 'SolanaMobileWalletAdapterProtocolError' && value.code === -1
}

/**
 * Authorize, then generate the SIWS message between two short MWA sessions and
 * sign it only for the account pinned by the first session. Keeping message
 * generation outside the wallet session matters: the Privy SDK's request is
 * aborted while the wallet activity holds the foreground. The signing session
 * must still contain the pinned account or the flow fails closed.
 */
export async function signWalletMessage(input: WalletSignInInput, makeMessage: (wallet: string) => Promise<string>) {
  async function authorize(wallet: RawWallet) {
    const params = { identity: input.identity, chain: input.chain }
    const token = input.authToken()
    let auth
    stage('authorize-request', { hasToken: !!token })
    try {
      auth = await wallet.authorize(token ? { ...params, auth_token: token } : params)
    } catch (error) {
      // Stale authorization is retried once without the token, like the SDK.
      if (!token || !authorizationFailed(error)) throw error
      stage('authorize-stale-token-retry')
      auth = await wallet.authorize(params)
    }
    if (!auth || !Array.isArray(auth.accounts) || !auth.accounts.length || typeof auth.auth_token !== 'string')
      throw new WalletSignInError('Wallet returned no authorized account.')
    stage('authorize-result', { accounts: auth.accounts.length })
    const accounts: AuthorizedAccount[] = auth.accounts.map((account) => {
      if (typeof account.address !== 'string') throw new WalletSignInError('Wallet returned an invalid account.')
      let decoded: Address
      try {
        decoded = getAddressCodec().decode(new Uint8Array(getBase64Encoder().encode(account.address)))
      } catch {
        throw new WalletSignInError('Wallet returned an invalid account.')
      }
      return {
        address: decoded,
        addressBase64: account.address,
        ...(typeof account.label === 'string' ? { label: account.label } : {}),
      }
    })
    const previous = input.selected()
    const selected = accounts.find((account) => account.addressBase64 === previous?.addressBase64) ?? accounts[0]
    await input.persist({ accounts, selectedAccount: selected, authToken: auth.auth_token })
    stage('authorize-persisted', { matchedPrevious: selected.addressBase64 === previous?.addressBase64 })
    return selected
  }
  async function session(name: string, callback: (wallet: RawWallet) => Promise<void>) {
    // The wallet activity must have handed the foreground back before a new
    // MWA session starts, otherwise the request can be delivered to no UI.
    if (input.foreground) await input.foreground()
    stage(name + '-session')
    await bounded(input.transact(callback), input.timeoutMs ?? defaultTimeoutMs)
    stage(name + '-done')
  }
  // Always pin from a fresh authorization: a cached selection may be stale
  // after an account switch, and signing for it shows no signature request.
  let pinned: AuthorizedAccount | undefined
  await session('authorize', async (wallet) => {
    pinned = await authorize(wallet)
  })
  if (!pinned) throw new WalletSignInError('Wallet did not complete authorization.')
  const account = pinned
  const message = await makeMessage(account.address)
  const bytes = new TextEncoder().encode(message)
  let signature: Uint8Array | undefined
  await session('sign', async (wallet) => {
    const selected = await authorize(wallet)
    if (selected.addressBase64 !== account.addressBase64)
      throw new WalletSignInError('Wallet account changed. Reconnect with the intended account.')
    stage('sign-request', { messageLength: bytes.length })
    // The MWA proxy accepts raw message bytes and encodes them for the wallet.
    const signed = await wallet.signMessages({
      addresses: [account.addressBase64],
      payloads: [bytes],
    })
    const encoded = Array.isArray(signed)
      ? signed[0]
      : (signed as { signed_payloads?: readonly string[] }).signed_payloads?.[0]
    const payload =
      typeof encoded === 'string'
        ? new Uint8Array(getBase64Encoder().encode(encoded))
        : encoded instanceof Uint8Array
          ? encoded
          : undefined
    if (!payload) throw new WalletSignInError('Wallet returned no signature.')
    stage('sign-response', { payloadLength: payload.length })
    signature = verifySignedMessage(payload, bytes, account.address) ?? undefined
    if (!signature) throw new WalletSignInError('Wallet signature could not be verified.')
  })
  if (!signature) throw new WalletSignInError('Wallet did not complete the request.')
  return { address: account.address, message, signature }
}
