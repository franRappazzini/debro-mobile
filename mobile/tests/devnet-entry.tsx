// Separate entry point selected by the devnet test build only.
import '../polyfill'
import { registerRootComponent } from 'expo'
import { useState } from 'react'
import { View, Text, Button } from 'react-native'
import { createSolanaDevnet, MobileWalletProvider, useMobileWallet } from '@wallet-ui/react-native-kit'
import {
  createTransactionMessage,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  appendTransactionMessageInstruction,
  compileTransaction,
  getBase64Decoder,
  getTransactionEncoder,
  pipe,
  createSolanaRpc,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { signVerified, WalletNotice } from '../src/tradeSigning'
const url = 'https://api.devnet.solana.com'
const identity = { name: 'DeBro devnet test', uri: 'https://debro-mobile-api.vercel.app' }
const cluster = createSolanaDevnet({ url })
const memo = 'DEBRO_DEVNET_SIGN_ONLY'
function Probe() {
  const { connect, account, signTransactions, chain, disconnect } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('Use only a disposable test wallet.')
  async function run() {
    if (busy) return
    setBusy(true)
    let phase = 'Connection'
    try {
      if (chain !== 'solana:devnet') throw Error()
      if (!account) {
        await connect()
        setResult('Connected to devnet')
        return
      }
      phase = 'Devnet blockhash'
      const { value } = await createSolanaRpc(url).getLatestBlockhash({ commitment: 'confirmed' }).send()
      phase = 'Sign and verify'
      const msg = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayer(account.address, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
        (m) => appendTransactionMessageInstruction(getAddMemoInstruction({ memo }), m),
      )
      const b64 = getBase64Decoder().decode(getTransactionEncoder().encode(compileTransaction(msg)))
      await signVerified(b64, account.address, signTransactions)
      setResult('PASS · v0 signature verified · Message unchanged · No broadcast')
    } catch (error) {
      setResult(error instanceof WalletNotice ? error.message : phase + ' failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 22, padding: 30, backgroundColor: 'white' }}>
      <Text style={{ fontSize: 24, color: '#141B3D' }}>DeBro · Devnet only</Text>
      <Text style={{ color: '#141B3D' }}>
        One v0 Memo instruction. No transfer, submission or fee. Disposable account is fee payer. Memo {memo}
      </Text>
      <Button disabled={busy} title={account ? 'Sign memo only' : 'Connect test wallet'} onPress={run} />
      <Text style={{ color: '#141B3D' }}>{result}</Text>
      {account && <Button title="Disconnect" disabled={busy} onPress={() => disconnect()} />}
    </View>
  )
}
function App() {
  return (
    <MobileWalletProvider identity={identity} cluster={cluster}>
      <Probe />
    </MobileWalletProvider>
  )
}
registerRootComponent(App)
