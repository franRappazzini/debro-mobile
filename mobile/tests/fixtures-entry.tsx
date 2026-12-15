// Test-only Android entry selected by tests/fixtures.gradle. The release
// entry never imports this file, and scripts/check-entry.py fails the fixture
// build if its marker is missing (or leaks into a release bundle).
import '../polyfill'
import { registerRootComponent } from 'expo'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MobileWalletProvider, createSolanaMainnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import {
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { ed25519 } from '@noble/curves/ed25519.js'
import catalog from '../src/catalog.json'
import { SharedPortfolio, Identity, LoginGate } from '../src/Account'
import { SessionContext } from '../src/session'
import ManagedTrade from '../src/ManagedTrade'
import BottomSheet from '../src/BottomSheet'
import { signVerified } from '../src/tradeSigning'
import { verifySignedMessage } from '../src/walletAuth'

const MARKER = 'DEBRO_FIXTURE_HARNESS'
const AAPL = catalog.find((a) => a.symbol === 'AAPLx')!
const SECRET = new Uint8Array(32).fill(7)
const PUBLIC = ed25519.getPublicKey(SECRET)
const WALLET = getBase58Decoder().decode(PUBLIC)
const ORDER = '11111111-1111-4111-8111-111111111111'
const COMMITMENT = 'c'.repeat(64)
const BLOCKHASH = '11111111111111111111111111111111'
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')

function holdings(at: number, empty = false) {
  return {
    cluster: 'mainnet',
    walletCount: 1,
    associatedWallets: [WALLET],
    positionsStatus: 'fresh',
    fetchedAt: at,
    fundsStatus: 'fresh',
    usdcAvailableAtoms: '250000000',
    usdcTotalAtoms: '250000000',
    solLamports: '1000000000',
    positions: empty
      ? []
      : [
          {
            asset: { id: AAPL.symbol.toLowerCase(), mint: AAPL.mint, verification: 'verified' },
            rawAmount: '100000000',
            baseAmount: '1',
            uiAmount: '1',
            multiplier: 1,
            decimals: 8,
            indicativeValueUsd: 250.5,
            quantityValidUntil: at + 600_000,
          },
        ],
  }
}
const pnl = (at: number) => ({
  retrievedAt: at,
  complete: true,
  tokens: [
    {
      mint: AAPL.mint,
      network: 'solana',
      decimals: 8,
      realizedPnlUsd: '12.5',
      unrealizedPnlUsd: '3.25',
      averageBuyPriceUsd: '200.4',
    },
  ],
})
const observation = (at: number) => ({
  network: 'solana-mainnet',
  assetId: AAPL.symbol.toLowerCase(),
  mint: AAPL.mint,
  priceScope: 'individual_xstock',
  priceFreshness: 'fresh',
  statisticsFreshness: 'fresh',
  indicativePriceUsd: '250.5',
  priceRetrievedAt: at,
})
const SIGNATURE = '5' + 'a'.repeat(87)
const page = (at: number, older: boolean) => ({
  network: 'mainnet',
  nextCursor: older ? null : 'page-2',
  trades: older
    ? [
        {
          id: 'trade-2',
          asset: { mint: AAPL.mint },
          side: 'sell',
          quantity: '0.25',
          blockTimeMs: at - 7_200_000,
          investment: { usdc: '60.1', signature: null },
        },
      ]
    : [
        {
          id: 'trade-1',
          asset: { mint: AAPL.mint },
          side: 'buy',
          quantity: '0.5',
          blockTimeMs: at - 3_600_000,
          investment: { usdc: '-120.25', signature: SIGNATURE },
        },
        {
          id: 'trade-2',
          asset: { mint: AAPL.mint },
          side: 'sell',
          quantity: '0.25',
          blockTimeMs: at - 7_200_000,
          investment: { usdc: '60.1', signature: null },
        },
      ],
})

type PortfolioKind = 'loading' | 'populated' | 'empty' | 'error' | 'history'
function portfolioBackend(kind: PortfolioKind) {
  return async (path: string) => {
    const at = Date.now()
    if (path.startsWith('portfolio?')) {
      if (kind === 'loading') return new Promise(() => {})
      if (kind === 'error') throw new Error('fixture holdings failure')
      return holdings(at, kind === 'empty')
    }
    if (path.startsWith('portfolio/pnl?')) return pnl(at)
    if (path.startsWith('trading/investment-history?')) return page(at, path.includes('before=page-2'))
    throw new Error('Unexpected fixture path')
  }
}
function fakeSession(client: (path: string, body?: object) => Promise<any>) {
  const at = Date.now()
  return {
    id: 'fixture-user',
    scope: 'a'.repeat(64),
    wallet: WALLET,
    wallets: [WALLET],
    select: () => {},
    kind: 'external',
    ready: true,
    refresh: () => {},
    client: async () => client,
    markets: [],
    observations: [observation(at)] as any,
    failed: false,
    embedded: [] as any,
  }
}

async function packet() {
  const message = appendTransactionMessageInstruction(
    getAddMemoInstruction({ memo: 'managed fixture' }),
    setTransactionMessageLifetimeUsingBlockhash(
      { blockhash: BLOCKHASH as any, lastValidBlockHeight: 1n },
      setTransactionMessageFeePayer(address(WALLET), createTransactionMessage({ version: 0 })),
    ),
  )
  const wire = getTransactionEncoder().encode(compileTransaction(message))
  const messageBytes = wire.slice(65)
  return {
    operationId: ORDER,
    commitment: COMMITMENT,
    executionMode: 'managed',
    transaction: getBase64Decoder().decode(wire),
    messageCommitment: hex(await crypto.subtle.digest('SHA-256', messageBytes)),
    expected: { signers: [WALLET], feePayer: WALLET, recentBlockhash: BLOCKHASH },
    expiresAt: Date.now() + 90_000,
  }
}

function signingProvider() {
  return {
    request: async ({ method, params }: any) => {
      if (method !== 'signTransaction') throw new Error('Unexpected provider method')
      const raw = new Uint8Array(params.transaction)
      raw.set(ed25519.sign(raw.slice(65), SECRET), 1)
      return { signedTransaction: getBase64Decoder().decode(raw) }
    },
  }
}

function tradeFixture(onResult: (value: string) => void) {
  return async (path: string, body?: any) => {
    const at = Date.now()
    if (path.startsWith('portfolio?')) return holdings(at)
    if (path === 'trading/canary-operation') {
      if (body.action === 'current') return { operationId: null }
      if (body.action === 'sign') {
        if (body.operationId !== ORDER || body.commitment !== COMMITMENT) throw new Error('bad signing binding')
        return packet()
      }
      if (body.action === 'submit') {
        const raw = getBase64Encoder().encode(body.signedTransaction)
        const tx = getTransactionDecoder().decode(raw)
        const signature = tx.signatures[address(WALLET)]
        const message = raw.slice(65)
        const valid =
          !!signature && signature.length === 64 && ed25519.verify(new Uint8Array(signature), message, PUBLIC)
        onResult(valid ? 'PASS · managed submit signature verified' : 'FAIL · managed submit signature')
        return { operationId: ORDER, status: valid ? 'finalized' : 'failed' }
      }
      if (body.action === 'status') return { operationId: ORDER, status: 'finalized' }
    }
    if (path === 'trading/mobile-review') {
      return {
        ...body,
        mint: AAPL.mint,
        operationId: ORDER,
        managed: true,
        canConfirm: true,
        commitment: COMMITMENT,
        walletKind: 'embedded',
        presentedAt: at,
        slippageBps: 50,
        requestedSlippageBps: 50,
        providerEconomics: {
          executionMode: 'managed',
          signatureFeeLamports: '5000',
          prioritizationFeeLamports: '0',
          rentFeeLamports: '0',
          feeBps: 10,
        },
        requestInputAtoms: '1000000',
        terms: {
          inputAtoms: '1000000',
          outputAtoms: '2',
          minimumOutputAtoms: '1',
          expiresAt: at + 120_000,
          display: { input: '1', output: '0.02', minimum: '0.01' },
        },
      }
    }
    throw new Error('Unexpected trade fixture path')
  }
}

function Providers({ client, session, children }: { client: QueryClient; session: any; children: React.ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
    </QueryClientProvider>
  )
}

function PortfolioScenario({ kind }: { kind: PortfolioKind }) {
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }), [])
  const session = useMemo(() => fakeSession(portfolioBackend(kind)), [kind])
  return (
    <Providers client={client} session={session}>
      <SharedPortfolio open={() => {}} assets={catalog as any} />
    </Providers>
  )
}

function TradeScenario() {
  const [result, setResult] = useState('Enter 1, review, then sign.')
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }), [])
  const session = useMemo(() => {
    const value = fakeSession(tradeFixture(setResult))
    value.embedded = [{ address: WALLET, getProvider: async () => signingProvider() }] as any
    return value
  }, [])
  return (
    <Providers client={client} session={session}>
      <BottomSheet label="trade fixture" close={() => {}}>
        <ManagedTrade asset={AAPL as any} side="buy" close={() => {}} initialAmount="1" />
      </BottomSheet>
      <Text style={{ position: 'absolute', bottom: 4, left: 8, right: 8, fontSize: 11 }}>{result}</Text>
    </Providers>
  )
}

function WalletProbe() {
  const { account, chain, connect, signMessages, signTransactions } = useMobileWallet()
  const [result, setResult] = useState('Connect Fake Wallet first.')
  const message = 'DeBro wallet fixture message. No transaction, no fee.'
  async function connectWallet() {
    try {
      const connected = await connect()
      setResult('Connected ' + connected.address.slice(0, 6) + '… · ' + chain)
    } catch {
      setResult('FAIL · wallet connection cancelled or unavailable')
    }
  }
  async function signSiws() {
    if (!account) return setResult('Connect Fake Wallet first.')
    try {
      const bytes = new TextEncoder().encode(message)
      const payload = new Uint8Array(await signMessages(bytes))
      const signature = verifySignedMessage(payload, bytes, account.address)
      setResult(
        signature
          ? 'PASS · SIWS signature extracted and verified (' + payload.length + ' bytes)'
          : 'FAIL · SIWS payload did not verify (' + payload.length + ' bytes)',
      )
    } catch {
      setResult('FAIL · message signing cancelled or unavailable')
    }
  }
  async function signMemo() {
    if (!account) return setResult('Connect Fake Wallet first.')
    try {
      const memo = appendTransactionMessageInstruction(
        getAddMemoInstruction({ memo: 'DEBRO_FIXTURE_HARNESS' }),
        setTransactionMessageLifetimeUsingBlockhash(
          { blockhash: BLOCKHASH as any, lastValidBlockHeight: 1n },
          setTransactionMessageFeePayer(account.address, createTransactionMessage({ version: 0 })),
        ),
      )
      const wire = getTransactionEncoder().encode(compileTransaction(memo))
      const signed = await signVerified(getBase64Decoder().decode(wire), account.address, signTransactions)
      setResult('PASS · MWA transaction signature verified ' + signed.signature.slice(0, 8) + '…')
    } catch (error) {
      setResult('FAIL · ' + (error instanceof Error ? error.message : 'transaction signing'))
    }
  }
  return (
    <ScrollView contentContainerStyle={{ gap: 12, padding: 20 }}>
      <Text style={{ fontSize: 18, fontWeight: '700' }}>Mobile Wallet Adapter probe</Text>
      <Text selectable>{account?.address ?? 'No wallet connected'}</Text>
      <Text>{result}</Text>
      <Pressable style={button} onPress={connectWallet}>
        <Text style={buttonText}>Connect Fake Wallet</Text>
      </Pressable>
      <Pressable style={button} onPress={signSiws}>
        <Text style={buttonText}>Sign SIWS message</Text>
      </Pressable>
      <Pressable style={button} onPress={signMemo}>
        <Text style={buttonText}>Sign memo transaction</Text>
      </Pressable>
    </ScrollView>
  )
}

const button = { backgroundColor: '#141B3D', borderRadius: 14, padding: 15 }
const buttonText = { color: 'white', fontWeight: '600' as const, textAlign: 'center' as const }

function Harness() {
  const [scenario, setScenario] = useState('')
  const items: [string, string][] = [
    ['loading', 'Portfolio · loading'],
    ['populated', 'Portfolio · holdings'],
    ['empty', 'Portfolio · empty'],
    ['error', 'Portfolio · error'],
    ['history', 'Portfolio · history + pagination + details'],
    ['trade', 'Managed trade · review, sign, submit'],
    ['wallet', 'MWA wallet · SIWS + transaction'],
    ['privy', 'Privy wallet login · real SDK'],
  ]
  if (!scenario)
    return (
      <ScrollView contentContainerStyle={{ gap: 10, padding: 20, paddingTop: 48 }}>
        <Text style={{ fontSize: 22, fontWeight: '700' }}>{MARKER}</Text>
        <Text>Test fixtures only. Not a release entry point.</Text>
        {items.map(([key, label]) => (
          <Pressable key={key} style={button} onPress={() => setScenario(key)}>
            <Text style={buttonText}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    )
  return (
    <View style={{ flex: 1, paddingTop: 32 }}>
      <Pressable style={{ padding: 12 }} onPress={() => setScenario('')}>
        <Text style={{ fontWeight: '700' }}>‹ Fixtures</Text>
      </Pressable>
      {scenario === 'trade' ? (
        <TradeScenario key={scenario} />
      ) : scenario === 'wallet' ? (
        <WalletProbe />
      ) : scenario === 'privy' ? (
        <Identity>
          <LoginGate>
            <Text>Fixture: signed in</Text>
          </LoginGate>
        </Identity>
      ) : (
        <PortfolioScenario key={scenario} kind={scenario as PortfolioKind} />
      )}
    </View>
  )
}

function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <MobileWalletProvider
          identity={{ name: 'DeBro fixture', uri: 'https://debro-mobile-api.vercel.app' }}
          cluster={createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' })}
        >
          <Harness />
        </MobileWalletProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

registerRootComponent(App)
