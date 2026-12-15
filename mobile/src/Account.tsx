import { PrivyProvider, usePrivy, useLoginWithEmail } from '@privy-io/expo'
import { useState, useEffect, type ReactNode } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { association, platform, positions, profit, indicative } from './platform'
import { s, red, Source } from './components'
import { stamp } from './market'

const appId = process.env.EXPO_PUBLIC_PRIVY_APP_ID
const clientId = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID
export const configured = !!appId && !!clientId
export function Identity({ children }: { children: ReactNode }) {
  return appId && clientId ? (
    <PrivyProvider appId={appId} clientId={clientId}>
      {children}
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
      {!leaving && !failed && <Linked key={user.id} id={user.id} />}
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
function Linked({ id }: { id: string }) {
  const { getAccessToken } = usePrivy()
  const [selected, select] = useState('')
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const q = useQuery({
    queryKey: ['debro', 'mainnet', id, selected],
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken()
      if (!token) throw Error('Signed out')
      const get = platform(token, signal)
      const session = await association(get, id)
      const wallet = session.wallets.includes(selected) ? selected : session.wallets[0]
      if (!wallet) return { ...session, wallet: '', holdings: null, pnl: null }
      const [holdings, pnl] = await Promise.all([
        positions(get, wallet).catch(() => null),
        profit(get, wallet).catch(() => null),
      ])
      return { ...session, wallet, holdings, pnl }
    },
  })
  const data = q.data
  if (q.isError || !data || now >= data.expires)
    return q.isPending ? (
      <Text>Checking linked wallets…</Text>
    ) : (
      <Button label="Account unavailable · Retry" onPress={() => void q.refetch()} />
    )
  return (
    <>
      <Text style={s.sub}>Linked mainnet wallets · Read only</Text>
      {!data.wallet && <Text>No linked Solana wallets.</Text>}
      {data.wallets.map((w) => (
        <Pressable key={w} onPress={() => select(w)} style={{ paddingVertical: 10 }}>
          <Text style={{ fontWeight: w === data.wallet ? '700' : '400' }}>{w}</Text>
        </Pressable>
      ))}
      {data.wallet && (
        <>
          <Text style={s.title}>DeBro holdings</Text>
          {data.holdings ? (
            <>
              <Text style={s.sub}>As of {stamp(data.holdings.at)}</Text>
              {!data.holdings.rows.length && <Text>No positions reported.</Text>}
              {data.holdings.rows.map((p) => (
                <Text key={p.symbol}>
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
        </>
      )}
      <Button label="Refresh account" disabled={q.isFetching} onPress={() => void q.refetch()} />
    </>
  )
}

export function Reference({ symbol }: { symbol: string }) {
  const { user, isReady, getAccessToken } = usePrivy()
  const q = useQuery({
    queryKey: ['reference', 'mainnet', user?.id, symbol],
    enabled: isReady && !!user,
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken()
      if (!token) throw Error('Signed out')
      return indicative(platform(token, signal), symbol)
    },
  })
  if (!isReady || !user) return null
  if (!q.data || q.isError)
    return <Text style={s.sub}>{q.isPending ? 'Checking DeBro…' : 'DeBro reference unavailable'}</Text>
  return (
    <View style={s.panel}>
      <Text style={s.title}>DeBro reference · USD</Text>
      <Text style={s.title}>${q.data.price}</Text>
      <Text style={s.sub}>
        24h change {q.data.change === null ? '—' : q.data.change + '%'} · Volume {q.data.volume ?? '—'}
      </Text>
      <Text style={s.sub}>Indicative · Retrieved {stamp(q.data.at)}</Text>
    </View>
  )
}
