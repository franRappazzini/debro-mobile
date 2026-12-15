import { PrivyProvider, usePrivy, useLoginWithEmail } from '@privy-io/expo'
import { useState, type ReactNode } from 'react'
import { ScrollView, RefreshControl, Pressable, Text, TextInput, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { positions, profit, historyPage, integrationOrigin } from './platform'
import { SessionProvider, useSession } from './session'
import { s, red, Source } from './components'
import { stamp } from './market'

const appId = process.env.EXPO_PUBLIC_PRIVY_APP_ID
const clientId = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID
export const configured = !!appId && !!clientId
export function Identity({ children }: { children: ReactNode }) {
  return appId && clientId ? (
    <PrivyProvider appId={appId} clientId={clientId}>
      <SessionProvider>{children}</SessionProvider>
    </PrivyProvider>
  ) : (
    <>{children}</>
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
  const { user, isReady, logout, error } = usePrivy()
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
function Login() {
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
  return (
    <View style={s.panel}>
      <Text style={s.title}>Existing DeBro account</Text>
      <Text style={s.sub}>Use your linked email. Signing in does not link or authorize an external wallet.</Text>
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
export function SharedPortfolio({ open }: { open: (symbol: string) => void }) {
  const session = useSession()!
  const { scope, wallet, id, client, refresh } = session
  const [cursor, page] = useState('')
  const q = useQuery({
    queryKey: ['holdings', id, scope, wallet, 'mainnet'],
    gcTime: 0,
    enabled: !!wallet,
    refetchInterval: 30000,
    queryFn: async ({ signal }) => positions(await client(signal), wallet),
  })
  const pnl = useQuery({
    queryKey: ['pnl', id, scope, wallet, 'mainnet'],
    gcTime: 0,
    enabled: !!wallet,
    queryFn: async ({ signal }) => profit(await client(signal), wallet),
  })
  const h = useQuery({
    queryKey: ['history', id, scope, wallet, 'mainnet', cursor],
    gcTime: 0,
    enabled: !!wallet && !!integrationOrigin,
    queryFn: async ({ signal }) => historyPage(await client(signal, true), wallet, cursor),
  })
  const data = { holdings: q.isError ? null : q.data, pnl: pnl.isError ? null : pnl.data }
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
                  {data.holdings.usdc ?? '—'} USDC · {data.holdings.sol ?? '—'} SOL
                </Text>
              )}
              <Text style={s.title}>DeBro holdings</Text>
              {data.holdings ? (
                <>
                  <Text style={s.sub}>As of {stamp(data.holdings.at)}</Text>
                  {!data.holdings.rows.length && <Text>No positions reported.</Text>}
                  {data.holdings.rows.map((p) => (
                    <Text style={{ paddingVertical: 10 }} onPress={() => open(p.symbol)} key={p.symbol}>
                      {p.symbol} · {p.amount}
                    </Text>
                  ))}
                </>
              ) : (
                <Text>Holdings unavailable</Text>
              )}
              <Text style={s.title}>Profit and loss · USD</Text>
              {data.pnl ? (
                <>
                  <Text style={s.sub}>
                    Retrieved {stamp(data.pnl.at)}
                    {data.pnl.complete ? '' : ' · Partial'}
                  </Text>
                  {!data.pnl.rows.length && <Text>No token results reported.</Text>}
                  {data.pnl.rows.map((p) => (
                    <View key={p.symbol}>
                      <Text style={s.title}>{p.symbol}</Text>
                      <Text>
                        Realized {p.realized ?? '—'} · Unrealized {p.unrealized ?? '—'}
                      </Text>
                      <Text>Average buy {p.average ?? '—'}</Text>
                    </View>
                  ))}
                </>
              ) : (
                <Text>Profit and loss unavailable</Text>
              )}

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
                      {t.side} {t.quantity ?? '—'} {t.symbol} · {t.cash ?? '—'} USDC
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
