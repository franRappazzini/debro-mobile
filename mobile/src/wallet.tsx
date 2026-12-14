import { useState } from 'react'
import { Text, View, Pressable } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getAddressEncoder } from '@solana/kit'
import { ed25519 } from '@noble/curves/ed25519.js'

export function Wallet() {
  const { account, accounts, store, connect, disconnect, signMessages } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function run(sign: boolean) {
    if (busy) return
    setBusy(true)
    setNotice('')
    try {
      if (sign && account) {
        const msg = new TextEncoder().encode(
          'DeBro wallet check. No transaction or permissions. ' + new Date().toISOString(),
        )
        const result = await signMessages(msg)
        if (!ed25519.verify(result.slice(-64), msg, new Uint8Array(getAddressEncoder().encode(account.address))))
          throw Error()
        setNotice('Signature verified · No funds moved')
      } else if (account) await disconnect()
      else await connect()
    } catch {
      setNotice('Wallet request cancelled or unavailable. Check your wallet and try again.')
    } finally {
      setBusy(false)
    }
  }
  async function choose(address: string) {
    if (busy) return
    const authorized = store.$accounts.get()
    const selectedAccount = authorized?.find((a) => a.address === address)
    const authToken = store.$authToken.get()
    if (!selectedAccount || !authorized || !authToken) return
    setNotice('')
    setBusy(true)
    try {
      await store.persist({ accounts: authorized, selectedAccount, authToken })
    } catch {
      setNotice('Unable to switch accounts. Reconnect your wallet.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ gap: 12 }}>
      {account && (
        <Text selectable style={{ color: '#141B3D' }}>
          {account.address}
        </Text>
      )}
      {account &&
        accounts
          ?.filter((a) => a.address !== account.address)
          .map((a) => (
            <Pressable
              key={a.address}
              disabled={busy}
              onPress={() => choose(a.address)}
              style={{ borderRadius: 14, backgroundColor: '#EBEBEE', padding: 15 }}
            >
              <Text style={{ fontWeight: '600', color: '#141B3D' }}>
                Switch to {a.address.slice(0, 6)}…{a.address.slice(-6)}
              </Text>
            </Pressable>
          ))}
      {(account ? [false, true] : [false]).map((sign) => (
        <Pressable
          key={String(sign)}
          disabled={busy}
          onPress={() => run(sign)}
          style={{ padding: 16, backgroundColor: '#141B3D', borderRadius: 14 }}
        >
          <Text style={{ color: 'white', fontWeight: '600', textAlign: 'center' }}>
            {sign ? 'Sign verification message' : account ? 'Disconnect' : 'Connect wallet'}
          </Text>
        </Pressable>
      ))}
      {!!notice && <Text style={{ color: '#141B3D' }}>{notice}</Text>}
    </View>
  )
}
