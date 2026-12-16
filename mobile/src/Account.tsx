import { compatibleMarketValuation } from './valuation'
import { PrivyProvider, usePrivy, useLoginWithSiws } from '@privy-io/expo'
import { useMobileWallet, fromUint8Array } from '@wallet-ui/react-native-kit'
import { compatibleWalletSession, verifySignedMessage, walletErrorDetail, WalletSignInError } from './walletAuth'
import { SafeAreaView } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import wordmark from './wordmark'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ScrollView,
  RefreshControl,
  Pressable,
  Text,
  View,
  ActivityIndicator,
  Linking,
} from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { positions, profit, historyPage, integrationOrigin } from './platform'
import { SessionProvider, useSession } from './session'
import { Logo, s, red, navy, Source } from './components'
import { usd, type Asset } from './market'

const appId = process.env.EXPO_PUBLIC_PRIVY_APP_ID
const clientId = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID
export const configured = !!appId && !!clientId
class WalletLoginNotice extends Error {}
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
  const { user, isReady, error, logout } = usePrivy()
  const cache = useQueryClient()
  const [clearing, setClearing] = useState<'idle' | 'failed'>('idle')
  const attempted = useRef<string | null>(null)
  const compatible = !!user && compatibleWalletSession(user.linked_accounts)
  const incompatible = isReady && !!user && !error && !compatible
  const session = incompatible ? (user.id ?? '') : null
  useEffect(() => {
    if (session === null) {
      attempted.current = null
      return
    }
    if (attempted.current === session) return
    attempted.current = session
    let active = true
    logout()
      .then(() => {
        if (!active) return
        cache.clear()
        setClearing('idle')
      })
      .catch(() => {
        if (active) setClearing('failed')
      })
    return () => {
      active = false
    }
  }, [session, logout, cache])
  if (isReady && compatible && !error) return <>{children}</>
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        contentContainerStyle={[s.pad, { flexGrow: 1, justifyContent: 'center', alignItems: 'center' }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 420, alignItems: 'center', gap: 14 }}>
          <SvgXml xml={wordmark} width={142} height={36} />
          <Text style={[s.h1, { textAlign: 'center' }]}>Sign in to DeBro</Text>
          {incompatible ? (
            clearing === 'failed' ? (
              <>
                <Text style={[s.sub, { textAlign: 'center' }]}>
                  Could not clear the previous embedded session. Retry before signing in.
                </Text>
                <Button
                  label="Retry sign-in reset"
                  onPress={() => {
                    attempted.current = null
                    setClearing('idle')
                  }}
                />
              </>
            ) : (
              <Text style={s.sub}>Clearing incompatible embedded session…</Text>
            )
          ) : isReady && !error ? (
            <Login />
          ) : (
            <Text style={s.sub}>
              {error ? 'Sign-in unavailable. Reopen DeBro to retry.' : 'Checking session…'}
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
function Login() {
  const { connect, signMessages, chain, store } = useMobileWallet()
  const { generateMessage, login } = useLoginWithSiws()
  const [pinned, setPinned] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [recovery, setRecovery] = useState(false)
  const [continuation, setContinuation] = useState<{ address: string } | null>(null)
  const flight = useRef(false)
  const latest = useRef({ signMessages, store })
  useEffect(() => {
    latest.current = { signMessages, store }
  })
  function fail(phase: string, error: unknown) {
    const detail = walletErrorDetail(error)
    console.info(JSON.stringify({ event: 'wallet_login_failed', stage: phase, ...detail }))
    let base: string
    if (error instanceof WalletLoginNotice || error instanceof WalletSignInError) base = error.message
    else if (chain !== 'solana:mainnet') base = 'Switch your wallet to Solana mainnet and try again.'
    else
      switch (phase) {
        case 'connect':
          base = 'Wallet connection was cancelled or unavailable. Unlock your wallet and try again.'
          break
        case 'message':
          base = 'Could not create the sign-in message. Check your connection and try again.'
          break
        case 'sign':
          base = 'The wallet did not return a signature. Approve the message request in your wallet and try again.'
          break
        case 'verify':
          base = 'The wallet signature could not be verified. Use the wallet account linked to DeBro.'
          break
        case 'privy':
          base = 'Wallet sign-in was not accepted. Use an eligible wallet and try again.'
          break
        default:
          base = 'Wallet sign-in failed. Try again.'
      }
    const code = detail.code ?? (detail.name !== 'Error' ? detail.name : '')
    setDiagnostic(code ? base + ' (' + code + ')' : base)
    setError(true)
  }
  async function continueSignIn(address: string, phase: { value: string }) {
    // Runs after a render, so the SDK sees the authorization persisted by connect().
    const { signMessages, store } = latest.current
    const selected = store.$selectedAccount.get()?.address
    if (selected && selected !== address)
      throw new WalletSignInError('Wallet account changed. Reconnect with the intended account.')
    phase.value = 'message'
    const { message } = await generateMessage({
      from: { domain: 'app.debro.finance', uri: 'debro-mobile://privy-login' },
      wallet: { address },
      chain: 'solana:mainnet',
    })
    const bytes = new TextEncoder().encode(message)
    phase.value = 'sign'
    console.info(JSON.stringify({ event: 'wallet_auth_stage', stage: 'sign-request', messageLength: bytes.length }))
    const signed = await signMessages(bytes)
    const payload = signed instanceof Uint8Array ? signed : undefined
    if (!payload) throw new WalletSignInError('Wallet returned no signature.')
    console.info(
      JSON.stringify({ event: 'wallet_auth_stage', stage: 'sign-response', payloadLength: payload.length }),
    )
    phase.value = 'verify'
    const signature = verifySignedMessage(payload, bytes, address)
    if (!signature)
      throw new WalletSignInError('Wallet signature could not be verified. Use the wallet account linked to DeBro.')
    phase.value = 'privy'
    await login({ message, signature: fromUint8Array(signature), wallet: { walletClientType: 'unknown' } })
  }
  // The signing step starts on the render after connect(), never in the same tick,
  // so signMessages() uses the persisted auth token and selected account.
  useEffect(() => {
    if (!continuation) return
    let active = true
    const phase = { value: 'message' }
    void (async () => {
      try {
        await continueSignIn(continuation.address, phase)
      } catch (error) {
        if (active) {
          setRecovery(true)
          fail(phase.value, error)
        }
      } finally {
        if (active) {
          flight.current = false
          setBusy(false)
          setContinuation(null)
        }
      }
    })()
    return () => {
      active = false
    }
    // `continuation` changes once per attempt; helpers read fresh values from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [continuation])
  function connectWallet() {
    if (flight.current) return
    flight.current = true
    setBusy(true)
    setError(false)
    setDiagnostic('')
    void (async () => {
      try {
        if (chain !== 'solana:mainnet')
          throw new WalletLoginNotice('Switch your wallet to Solana mainnet and try again.')
        console.info(JSON.stringify({ event: 'wallet_auth_stage', stage: 'connect-request' }))
        const account = await connect()
        if (!account?.address) throw new WalletSignInError('Wallet returned no authorized account.')
        setPinned(account.address)
        setRecovery(false)
        console.info(JSON.stringify({ event: 'wallet_auth_stage', stage: 'connect-result' }))
        // One button press: continue through signing and Privy login.
        setContinuation({ address: account.address })
      } catch (error) {
        flight.current = false
        setBusy(false)
        fail('connect', error)
      }
    })()
  }
  function retrySignIn() {
    if (!pinned || flight.current) return
    flight.current = true
    setBusy(true)
    setError(false)
    setDiagnostic('')
    setRecovery(false)
    setContinuation({ address: pinned })
  }
  return (
    <View style={[s.panel, { width: '100%' }]}>
      {!pinned ? (
        <Button label="Connect Wallet" disabled={busy} onPress={connectWallet} />
      ) : (
        <>
          <Text style={[s.sub, { textAlign: 'center' }]}>
            Wallet {pinned.slice(0, 6)}…{pinned.slice(-5)}
          </Text>
          {recovery && !busy && (
            <Button label="Sign in with wallet" disabled={busy} onPress={retrySignIn} />
          )}
          <Button
            label="Use another wallet"
            disabled={busy}
            onPress={() => {
              setPinned('')
              setRecovery(false)
              setError(false)
              setDiagnostic('')
            }}
          />
        </>
      )}
      {busy && <Text style={[s.sub, { textAlign: 'center' }]}>Waiting for your wallet…</Text>}
      {error && (
        <Text accessibilityLiveRegion="polite" style={{ color: red, textAlign: 'center' }}>
          {diagnostic || 'Wallet sign-in failed. Try again.'}
        </Text>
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
  const [tab, setTab] = useState<'holdings' | 'history'>('holdings')
  const [historyCursor, setHistoryCursor] = useState('')
  const [historyExpanded, setHistoryExpanded] = useState<string | null>(null)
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
    queryKey: ['history', id, scope, wallet, 'mainnet', historyCursor],
    gcTime: 300000,
    staleTime: 30000,
    enabled: !!wallet && !!integrationOrigin,
    queryFn: async ({ signal }) => historyPage(await client(signal, true), wallet, historyCursor),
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
  const stamp = (time: number | null) =>
    time ? new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time unavailable'
  const formatAmount = (value: string | null) => value ?? 'Unavailable'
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
          <View style={s.tabs}>
            <Pressable
              onPress={() => setTab('holdings')}
              style={[s.tab, tab === 'holdings' && s.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'holdings' }}
            >
              <Text style={[s.tabText, tab === 'holdings' && s.tabTextActive]}>Holdings</Text>
            </Pressable>
            <Pressable
              onPress={() => setTab('history')}
              style={[s.tab, tab === 'history' && s.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'history' }}
            >
              <Text style={[s.tabText, tab === 'history' && s.tabTextActive]}>History</Text>
            </Pressable>
          </View>
          {q.isPending ? (
            <ActivityIndicator color={navy} style={{ marginTop: 48, alignSelf: 'center' }} accessibilityLabel="Loading balances" />
          ) : (
            tab === 'holdings' ? (
              <View style={s.panel}>
                {data.holdings && (
                  <View style={s.summaryRow}>
                    <View style={s.summaryCol}>
                      <Text style={s.summaryLabel}>xStocks value</Text>
                      <Text style={s.summaryValue}>{total !== null ? usd(total) : 'Unavailable'}</Text>
                    </View>
                    <View style={s.summaryCol}>
                      <Text style={s.summaryLabel}>USDC</Text>
                      <Text style={s.summaryValue}>{format(data.holdings.usdc)}</Text>
                    </View>
                    <View style={s.summaryCol}>
                      <Text style={s.summaryLabel}>SOL</Text>
                      <Text style={s.summaryValue}>{format(data.holdings.sol)}</Text>
                    </View>
                  </View>
                )}
                <Text style={s.note}>
                  Available USDC ·{' '}
                  {format(
                    data.holdings && !q.isError && now - data.holdings.at < 60000 ? data.holdings.availableUsdc : null,
                  )}
                </Text>
                <Text style={s.note}>Balances as of {data.holdings ? stamp(data.holdings.at) : '—'}</Text>
                {q.isError && <Text style={s.warning}>Balances could not refresh</Text>}
                <Text style={s.heading}>Holdings</Text>
                {data.holdings ? (
                  <>
                    {!data.holdings.rows.length && <Text style={s.note}>No positions reported.</Text>}
                    {rows?.map((p) => {
                      const result = pnlBySymbol.get(p.symbol)
                      const asset = assets.find((a) => a.symbol === p.symbol)
                      return (
                        <Pressable
                          style={[s.row, { paddingVertical: 10 }]}
                          onPress={() => open(p.symbol)}
                          key={p.symbol}
                        >
                          {asset && <Logo asset={asset} />}
                          <View style={{ flex: 1 }}>
                            <Text style={s.holdingSymbol}>{p.symbol} · {formatAmount(p.amount)}</Text>
                            {result && (
                              <Text style={s.sub}>
                                Avg buy {format(result.average, true)} · Realized {format(result.realized, true)} ·
                                Unrealized {format(result.unrealized, true)}
                              </Text>
                            )}
                            {p.stale && p.value !== null && <Text style={s.warning}>Last known value</Text>}
                          </View>
                          <Text style={s.holdingValue}>{p.value !== null ? usd(p.value) : 'Unavailable'}</Text>
                        </Pressable>
                      )
                    })}
                  </>
                ) : (
                  <Text>Holdings unavailable</Text>
                )}
                <Text style={s.note}>
                  {data.pnl
                    ? (data.pnl.complete ? 'P&L as of ' : 'Partial P&L as of ') + stamp(data.pnl.at)
                    : 'P&L unavailable'}
                </Text>
                <Source />
              </View>
            ) : (
              <View style={s.panel}>
                <Text style={s.heading}>Transaction history</Text>
                {h.data && !h.isError ? (
                  <>
                    {!h.data.rows.length && <Text style={s.note}>No trades reported.</Text>}
                    {h.data.rows.map((t) => {
                      const asset = assets.find((a) => a.symbol === t.symbol)
                      const isExpanded = historyExpanded === t.id
                      const signature = t.signature
                      return (
                        <View key={t.id} style={s.historyItem}>
                          <Pressable
                            onPress={() => setHistoryExpanded(isExpanded ? null : t.id)}
                            style={s.historyRow}
                            accessibilityRole="button"
                          >
                            <View style={s.historyLeft}>
                              {asset && (
                                <View style={s.historyLogo}>
                                  <Text style={s.historyLogoText}>{asset.symbol[0]}</Text>
                                </View>
                              )}
                              <View style={s.historyInfo}>
                                <Text style={s.historySymbol}>{t.side === 'buy' ? 'Buy' : 'Sell'} {t.symbol}</Text>
                                <Text style={s.historyMeta}>
                                  {t.quantity ? formatAmount(t.quantity) + ' tokens' : 'Quantity unavailable'}
                                  {t.cash ? ' · ' + (t.cash.startsWith('-') ? '' : '+') + formatAmount(t.cash) + ' USDC' : ''}
                                </Text>
                              </View>
                            </View>
                            <View style={s.historyRight}>
                              <Text style={s.historyDate}>{stamp(t.at)}</Text>
                              {isExpanded && <Text style={s.expandHint}>Tap to collapse</Text>}
                            </View>
                          </Pressable>
                          {isExpanded && signature && (
                            <View style={s.historyDetails}>
                              <View style={s.detailRow}>
                                <Text style={s.detailLabel}>Transaction ID</Text>
                                <Text selectable style={s.detailValue}>{t.id}</Text>
                              </View>
                              <View style={s.detailRow}>
                                <Text style={s.detailLabel}>Signature</Text>
                                <Text selectable style={s.detailValue}>{signature}</Text>
                              </View>
                              <Pressable
                                style={s.explorerLink}
                                onPress={() =>
                                  Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(signature)).catch(
                                    () => undefined,
                                  )
                                }
                              >
                                <Text style={s.explorerLinkText}>View on Solana Explorer ↗</Text>
                              </Pressable>
                              <View style={s.detailRow}>
                                <Text style={s.detailLabel}>Status</Text>
                                <Text style={s.detailValue}>Confirmed</Text>
                              </View>
                            </View>
                          )}
                          {isExpanded && !signature && (
                            <View style={s.historyDetails}>
                              <View style={s.detailRow}>
                                <Text style={s.detailLabel}>Transaction ID</Text>
                                <Text selectable style={s.detailValue}>{t.id}</Text>
                              </View>
                              <View style={s.detailRow}>
                                <Text style={s.detailLabel}>Status</Text>
                                <Text style={s.detailValue}>Pending / Unavailable</Text>
                              </View>
                            </View>
                          )}
                        </View>
                      )
                    })}
                    {h.data.next && (
                      <Pressable style={s.loadMore} onPress={() => setHistoryCursor(h.data.next!)} accessibilityRole="button">
                        <Text style={s.loadMoreText}>Load older trades</Text>
                      </Pressable>
                    )}
                    {!!historyCursor && (
                      <Pressable style={s.loadMore} onPress={() => setHistoryCursor('')} accessibilityRole="button">
                        <Text style={s.loadMoreText}>Back to latest</Text>
                      </Pressable>
                    )}
                  </>
                ) : (
                  <Text style={s.sub}>
                    {integrationOrigin && h.isPending ? 'Loading…' : 'History unavailable. Check DeBro Web.'}
                  </Text>
                )}
              </View>
            )
          )}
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
