import { compatibleMarketValuation } from './valuation'
import { PrivyProvider, usePrivy, useLoginWithEmail, useLoginWithSiws } from '@privy-io/expo'
import { useMobileWallet, fromUint8Array } from '@wallet-ui/react-native-kit'
import { SafeAreaView } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import wordmark from './wordmark'
import { useEffect, useState, type ReactNode } from 'react'
import { ScrollView, RefreshControl, Pressable, Text, TextInput, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { positions, profit, historyPage, integrationOrigin } from './platform'
import { SessionProvider, useSession } from './session'
import { Logo, s, red, Source } from './components'
import { stamp, usd, type Asset } from './market'

const appId = process.env.EXPO_PUBLIC_PRIVY_APP_ID
const clientId = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID
export const configured = !!appId && !!clientId
export function Identity({ children }: { children: ReactNode }) {
  return appId && clientId ? (
    <PrivyProvider appId={appId} clientId={clientId}>
      <SessionProvider>{children}</SessionProvider>
    </PrivyProvider>
  ) : (
    <SafeAreaView style={s.pad}>
      <Text>DeBro sign-in is unavailable.</Text>
    </SafeAreaView>
  )
}
function Button({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} style={[s.action, { opacity: disabled ? 0.6 : 1 }]} onPress={onPress}>
      <Text style={s.label}>{label}</Text>
    </Pressable>
  )
}
export function Account() {
  const cache = useQueryClient()
  const { user, isReady, logout, error } = usePrivy()
  const { disconnect, account } = useMobileWallet()
  const [leaving, setLeaving] = useState(false)
  const [failed, setFailed] = useState(false)
  if (error || !isReady) return <Text style={s.sub}>{error ? 'Account unavailable' : 'Checking session…'}</Text>
  if (!user) return <Login />
  return (
    <View style={s.panel}>
      <Text style={s.title}>DeBro account</Text>
      <Button
        label="Sign out of DeBro"
        disabled={leaving}
        onPress={async () => {
          setLeaving(true)
          try {
            await logout()
            cache.clear()
            if (account) await disconnect().catch(() => undefined)
            setFailed(false)
          } catch {
            setFailed(true)
          } finally {
            setLeaving(false)
          }
        }}
      />
      {failed && <Text style={{ color: red }}>Sign-out failed. Retry before switching users.</Text>}
      {!leaving && !failed && <Linked />}
    </View>
  )
}
export function LoginGate({ children }: { children: ReactNode }) {
  const { user, isReady, error } = usePrivy()
  if (isReady && user && !error) return <>{children}</>
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        contentContainerStyle={[s.pad, { flexGrow: 1, justifyContent: 'center' }]}
        keyboardShouldPersistTaps="handled"
      >
        <SvgXml xml={wordmark} width={142} height={36} />
        <Text style={s.h1}>Sign in to DeBro</Text>
        {isReady && !error ? (
          <Login />
        ) : (
          <Text>{error ? 'Sign-in unavailable. Reopen DeBro to retry.' : 'Checking session…'}</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
function Login() {
  const [emailMode, setEmailMode] = useState(false)
  const { connect, store, signMessages } = useMobileWallet()
  const { generateMessage, login } = useLoginWithSiws()
  async function walletLogin() {
    setBusy(true)
    setError(false)
    try {
      if (!store.$selectedAccount.get()) await connect()
      const address = store.$selectedAccount.get()?.address
      if (!address) throw Error()
      const { message } = await generateMessage({
        from: { domain: 'app.debro.finance', uri: 'debro-mobile://privy-login' },
        wallet: { address },
        chain: 'solana:mainnet',
      })
      const signature = await signMessages(new TextEncoder().encode(message))
      if (store.$selectedAccount.get()?.address !== address) throw Error()
      await login({ message, signature: fromUint8Array(signature), disableSignup: true })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const [email, setEmail] = useState(''),
    [code, setCode] = useState(''),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  async function submit() {
    setBusy(true)
    setError(false)
    try {
      if (sent) await loginWithCode({ email: email.trim(), code: code.trim(), disableSignup: true })
      else {
        await sendCode({ email: email.trim() })
        setSent(true)
      }
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  if (!emailMode)
    return (
      <View style={s.panel}>
        <Button label="Connect Wallet" disabled={busy} onPress={walletLogin} />
        <Button
          label="Continue with Email"
          disabled={busy}
          onPress={() => {
            setError(false)
            setEmailMode(true)
          }}
        />
        {error && <Text style={{ color: red }}>Wallet sign-in failed. Try again or use your linked email.</Text>}
      </View>
    )
  return (
    <View style={s.panel}>
      <Text style={s.title}>Continue with Email</Text>
      <TextInput
        style={[s.field, { flex: 0 }]}
        value={email}
        editable={!busy && !sent}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="Email address"
      />
      {sent && (
        <TextInput
          style={[s.field, { flex: 0 }]}
          value={code}
          editable={!busy}
          onChangeText={setCode}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="Email code"
        />
      )}
      {error && <Text style={{ color: red }}>Could not verify. Check your email and try again.</Text>}
      <Button
        label={sent ? 'Sign in' : 'Send code'}
        disabled={busy || !(sent ? code : email).trim()}
        onPress={submit}
      />
      {sent && (
        <Button
          label="Start over"
          disabled={busy}
          onPress={() => {
            setSent(false)
            setCode('')
            setError(false)
          }}
        />
      )}
    </View>
  )
}

function Linked() {
  const session = useSession()
  if (!session) return null
  const { wallet, wallets, kind, select, refresh, ready } = session
  return (
    <>
      <Text style={s.sub}>Mainnet · {wallet ? kind : ready ? 'Select a linked wallet' : 'Checking session'}</Text>
      {wallets.map((w) => (
        <Pressable key={w} onPress={() => select(w)} style={{ paddingVertical: 10 }}>
          <Text style={{ fontWeight: w === wallet ? '700' : '400' }}>
            {wallet === w ? '✓ ' : ''}
            {w}
          </Text>
        </Pressable>
      ))}
      {!wallets.length && (
        <Text style={s.sub}>{ready ? 'No associated wallets.' : 'Associated wallets unavailable.'}</Text>
      )}
      <Button label="Refresh account" onPress={refresh} />
    </>
  )
}
export function SharedPortfolio({ open, assets }: { open: (symbol: string) => void; assets: Asset[] }) {
  const session = useSession()!
  const { scope, wallet, id, client, refresh } = session
  const [cursor, page] = useState('')
  const q = useQuery({
    queryKey: ['holdings', id, scope, wallet, 'mainnet'],
    gcTime: 300000,
    staleTime: 30000,
    enabled: !!wallet,
    refetchInterval: 30000,
    queryFn: async ({ signal }) => positions(await client(signal), wallet),
  })
  const pnl = useQuery({
    queryKey: ['pnl', id, scope, wallet, 'mainnet'],
    gcTime: 300000,
    staleTime: 30000,
    enabled: !!wallet,
    queryFn: async ({ signal }) => profit(await client(signal), wallet),
  })
  const h = useQuery({
    queryKey: ['history', id, scope, wallet, 'mainnet', cursor],
    gcTime: 300000,
    staleTime: 30000,
    enabled: !!wallet && !!integrationOrigin,
    queryFn: async ({ signal }) => historyPage(await client(signal, true), wallet, cursor),
  })
  const data = { holdings: q.data, pnl: pnl.data }
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const rows = data.holdings?.rows.map((p) => {
    const valuation = compatibleMarketValuation(
      p.evidence,
      session.observations?.find((row) => row?.mint === p.evidence.asset.mint),
    )
    const expired = p.expires !== undefined && p.expires <= now
    const aged =
      valuation?.observedAt == null || valuation.observedAt > now + 60000 || now - valuation.observedAt > 86400000
    return {
      ...p,
      value: expired ? null : aged ? p.value : (valuation?.value ?? p.value),
      stale: valuation?.stale && (session.failed || now - (valuation.observedAt ?? 0) > 900000),
    }
  })
  const pnlBySymbol = new Map(data.pnl?.rows.map((row) => [row.symbol, row]))
  const total = rows?.every((p) => p.value !== null) ? rows.reduce((sum, p) => sum + (p.value ?? 0), 0) : null
  return (
    <ScrollView
      contentContainerStyle={s.pad}
      refreshControl={
        <RefreshControl
          refreshing={q.isRefetching}
          onRefresh={() => {
            refresh()
            if (wallet) {
              void q.refetch()
              void pnl.refetch()
              if (integrationOrigin) void h.refetch()
            }
          }}
        />
      }
    >
      <Text style={s.h1}>Portfolio</Text>
      {!wallet ? (
        <Linked />
      ) : (
        <>
          <Text style={s.sub}>
            Mainnet · {session.kind} · {wallet.slice(0, 6)}…{wallet.slice(-5)}
          </Text>
          {q.isPending ? (
            <Text>Checking holdings…</Text>
          ) : (
            <View style={s.panel}>
              {data.holdings && (
                <Text style={s.title}>
                  {format(data.holdings.usdc)} USDC · {format(data.holdings.sol)} SOL
                </Text>
              )}
              <Text style={s.title}>Portfolio value · {usd(total)}</Text>
              <Text style={s.sub}>
                Available USDC ·{' '}
                {format(
                  data.holdings && !q.isError && now - data.holdings.at < 60000 ? data.holdings.availableUsdc : null,
                )}
              </Text>
              {q.isError && <Text style={s.sub}>Balances could not refresh</Text>}
              {data.holdings ? (
                <>
                  <Text style={s.sub}>As of {stamp(data.holdings.at)}</Text>
                  {!data.holdings.rows.length && <Text>No positions reported.</Text>}
                  {rows?.map((p) => {
                    const result = pnlBySymbol.get(p.symbol)
                    const asset = assets.find((a) => a.symbol === p.symbol)
                    return (
                      <Pressable style={[s.row, { paddingVertical: 10 }]} onPress={() => open(p.symbol)} key={p.symbol}>
                        {asset && <Logo asset={asset} />}
                        <View style={{ flex: 1 }}>
                          <Text>
                            {p.symbol} · {format(p.amount)}
                          </Text>
                          {result && (
                            <Text style={s.sub}>
                              Avg buy {format(result.average, true)} · Realized {format(result.realized, true)} ·
                              Unrealized {format(result.unrealized, true)}
                            </Text>
                          )}
                          {p.stale && p.value !== null && <Text style={s.sub}>Last known value</Text>}
                        </View>
                        <Text>{usd(p.value)}</Text>
                      </Pressable>
                    )
                  })}
                </>
              ) : (
                <Text>Holdings unavailable</Text>
              )}
              <Text style={s.sub}>
                {data.pnl
                  ? (data.pnl.complete ? 'P&L as of ' : 'Partial P&L as of ') + stamp(data.pnl.at)
                  : 'P&L unavailable'}
              </Text>
              <Source />
            </View>
          )}
          <View style={s.panel}>
            <Text style={s.title}>Transaction history</Text>
            {h.data && !h.isError ? (
              <>
                {!h.data.rows.length && <Text>No trades reported.</Text>}
                {h.data.rows.map((t) => (
                  <View key={t.id}>
                    <Text>
                      {t.side} {format(t.quantity)} {t.symbol} · {format(t.cash)} USDC
                    </Text>
                    <Text style={s.sub}>{t.at ? stamp(t.at) : 'Time unavailable'}</Text>
                  </View>
                ))}
                {h.data.next && <Button label="Older trades" onPress={() => page(h.data.next!)} />}
                {!!cursor && <Button label="Latest" onPress={() => page('')} />}
              </>
            ) : (
              <Text style={s.sub}>
                {integrationOrigin && h.isPending ? 'Loading…' : 'History unavailable. Check DeBro Web.'}
              </Text>
            )}
          </View>
        </>
      )}
    </ScrollView>
  )
}

function format(value: string | null, money = false) {
  if (value === null) return '—'
  const n = Number(value)
  return money ? usd(n) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(n)
}
