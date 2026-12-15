import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { type Asset, live, origin } from './market'
import { Wallet } from './wallet'

type Balance = {
  symbol: string
  atoms: string | null
  amount: string | null
  multiplier: string | null
  spendableAtoms: string
}
type Snapshot = { balances: Balance[]; updatedAt: number; validUntil: number }
type Props = { assets: Asset[]; open: (symbol: string) => void }
const navy = '#141B3D'
const muted = '#5D5F67'
const symbols = [...live.map((a) => a.symbol), 'SOL', 'USDC']
const decimal = (value: unknown) => typeof value === 'string' && /^\d{1,24}(\.\d{1,20})?$/.test(value)

async function readPortfolio(wallet: string, signal: AbortSignal): Promise<Snapshot> {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel)
  const timeout = setTimeout(cancel, 14000)
  try {
    const response = await fetch(origin + '/api/portfolio?wallet=' + encodeURIComponent(wallet), {
      signal: controller.signal,
    })
    if (!response.ok)
      throw Error(response.status === 429 ? 'Rate limited. Try again in one minute.' : 'Balances unavailable.')
    const snapshot: Snapshot = await response.json()
    const { updatedAt, validUntil, balances } = snapshot
    if (
      !Number.isSafeInteger(updatedAt) ||
      !Number.isSafeInteger(validUntil) ||
      validUntil <= updatedAt ||
      updatedAt > Date.now() + 60000 ||
      !Array.isArray(balances) ||
      balances.length !== symbols.length ||
      !symbols.every((s) => balances.some((b) => b.symbol === s)) ||
      !balances.every(
        (b) =>
          b.amount === null ||
          (decimal(b.amount) && typeof b.atoms === 'string' && /^\d{1,20}$/.test(b.atoms) && decimal(b.multiplier)),
      )
    )
      throw Error('Could not verify balances.')
    return snapshot
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}

// xStocks use eight decimals. Multiply the exact binary mint scale by raw atoms
// and the decimal USD quote. Round only for display, including the subtotal.
type USD = { n: bigint; d: bigint }
function valuation(balance: Balance, asset: Asset | undefined, now: number): USD | null {
  const price = asset?.price
  const stamp = asset?.updatedAt
  if (
    balance.amount === null ||
    !balance.atoms ||
    !balance.multiplier ||
    !price ||
    price <= 0 ||
    !stamp ||
    now - stamp > 600000 ||
    stamp > now + 60000
  )
    return null
  const [whole, fraction = ''] = String(price).split('.')
  if (!decimal(String(price))) return null
  const bytes = new DataView(new ArrayBuffer(8))
  bytes.setFloat64(0, Number(balance.multiplier))
  const high = BigInt(bytes.getUint32(0))
  const exponent = high >> 20n
  if (exponent === 0n || exponent > 1075n) return null
  const mantissa = (1n << 52n) + ((high & 0xfffffn) << 32n) + BigInt(bytes.getUint32(4))
  return {
    n: BigInt(balance.atoms) * mantissa * BigInt(whole + fraction),
    d: (1n << (1075n - exponent)) * BigInt('1' + '0'.repeat(8 + fraction.length)),
  }
}

function usd({ n, d }: USD) {
  const cents = (n * 200n + d) / (2n * d)
  if (n > 0n && cents === 0n) return '<$0.01'
  const whole = String(cents / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return '$' + whole + '.' + String(cents % 100n).padStart(2, '0')
}

function formatAmount(value: string | null) {
  return value ?? 'Unavailable'
}

function Holdings({ assets, open, data, failed }: Props & { data: Snapshot; failed: boolean }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  const stale = failed || now >= data.validUntil
  const cash = data.balances.filter((b) => b.symbol === 'SOL' || b.symbol === 'USDC')
  const positions = data.balances
    .filter((b) => !cash.includes(b) && (b.atoms !== '0' || b.amount === null))
    .map((balance) => {
      const asset = assets.find((a) => a.symbol === balance.symbol)
      return { balance, asset, value: stale ? null : valuation(balance, asset, now) }
    })
  let total: USD | null = { n: 0n, d: 1n }
  for (const { value } of positions) {
    if (!value) {
      total = null
      break
    }
    total = { n: total.n * value.d + value.n * total.d, d: total.d * value.d }
  }
  return (
    <>
      <View style={s.panel}>
        <View style={s.summaryRow}>
          <View style={s.summaryCol}>
            <Text style={s.summaryLabel}>xStocks value</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={s.summaryValue}>
              {total ? usd(total) : 'Unavailable'}
            </Text>
          </View>
          <View style={s.summaryCol}>
            <Text style={s.summaryLabel}>USDC</Text>
            <Text style={s.summaryValue}>{cash.find((b) => b.symbol === 'USDC')?.amount ?? 'Unavailable'}</Text>
          </View>
          <View style={s.summaryCol}>
            <Text style={s.summaryLabel}>SOL</Text>
            <Text style={s.summaryValue}>{cash.find((b) => b.symbol === 'SOL')?.amount ?? 'Unavailable'}</Text>
          </View>
        </View>
        <Text style={s.note}>Balances as of {new Date(data.updatedAt).toLocaleTimeString()}</Text>
        {stale && (
          <Text accessibilityLiveRegion="polite" style={s.warning}>
            Balances may be out of date. Pull down to refresh.
          </Text>
        )}
        {!total && <Text style={s.warning}>A balance or recent price is unavailable. The total is hidden.</Text>}
        <Pressable
          accessibilityRole="link"
          style={s.link}
          onPress={() =>
            void Linking.openURL('https://www.coingecko.com/en/api').catch(() =>
              Alert.alert('Unable to open CoinGecko.'),
            )
          }
        >
          <Text style={s.linkText}>Powered by CoinGecko API ↗</Text>
        </Pressable>
      </View>
      <Text style={s.heading}>Holdings</Text>
      <View style={s.panel}>
        {positions.length === 0 && (
          <Text style={s.note}>
            No supported xStocks in this wallet yet. Browse Markets to explore available stocks and ETFs.
          </Text>
        )}
        {positions.map(({ balance: b, asset, value }, i) => (
          <Pressable
            key={b.symbol}
            disabled={!asset}
            accessibilityRole={asset ? 'button' : undefined}
            onPress={() => open(b.symbol)}
            style={({ pressed }) => [s.row, i > 0 && s.divider, pressed && { opacity: 0.6 }]}
          >
            <View style={s.line}>
              <Text style={s.label}>
                {b.symbol}
                {asset ? '  ›' : ''}
              </Text>
              <Text style={s.number}>{value ? usd(value) : 'Unavailable'}</Text>
            </View>
            <View style={s.details}>
              <Text style={s.note}>
                {b.amount === null ? 'Balance unavailable' : b.amount + ' tokens'}
                {b.amount !== null && b.spendableAtoms === '0' ? ' · Not spendable' : ''}
              </Text>
              {value && asset?.updatedAt && (
                <Text style={s.note}>Price as of {new Date(asset.updatedAt).toLocaleTimeString()}</Text>
              )}
            </View>
          </Pressable>
        ))}
      </View>
      <Text style={s.note}>
        Confirmed Solana mainnet balances. Only associated token accounts are included. Spendable amounts are checked
        again before trading.
      </Text>
    </>
  )
}

type HistoryTrade = {
  id: string
  symbol: string
  side: 'buy' | 'sell'
  quantity: string | null
  cash: string | null
  at: number | null
  signature: string | null
}

async function readHistory(wallet: string, before: string, signal: AbortSignal): Promise<{ rows: HistoryTrade[]; next: string | null }> {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel)
  const timeout = setTimeout(cancel, 14000)
  try {
    const response = await fetch(
      origin + '/api/trading/investment-history?wallet=' + encodeURIComponent(wallet) + (before ? '&before=' + encodeURIComponent(before) : ''),
      { signal: controller.signal }
    )
    if (!response.ok)
      throw Error(response.status === 429 ? 'Rate limited. Try again in one minute.' : 'History unavailable.')
    const data = await response.json()
    if (data.network !== 'mainnet' || !Array.isArray(data.trades) || data.trades.length > 15)
      throw Error('History unavailable')
    return {
      next: typeof data.nextCursor === 'string' ? data.nextCursor : null,
      rows: data.trades.map((row: any) => {
        const asset = live.find((a) => a.mint === row.asset.mint)
        if (!asset || !['buy', 'sell'].includes(row.side) || typeof row.id !== 'string') throw Error('Unknown trade')
        return {
          id: row.id,
          symbol: asset.symbol,
          side: row.side,
          quantity: row.quantity,
          cash: row.investment?.usdc ?? null,
          at: row.blockTimeMs ?? null,
          signature: row.investment?.signature ?? null,
        }
      }),
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}

function History({ wallet, assets }: { wallet: string; assets: Asset[] }) {
  const [cursor, setCursor] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const client = useQueryClient()
  const q = useQuery({
    queryKey: ['history', wallet, cursor],
    enabled: !!wallet,
    queryFn: ({ signal }) => readHistory(wallet, cursor, signal),
    gcTime: 300000,
    staleTime: 30000,
  })
  function refresh() {
    if (!wallet || q.isFetching) return
    void q.refetch()
    void client.invalidateQueries({ queryKey: ['portfolio', wallet] })
  }
  const stamp = (time: number | null) =>
    time ? new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time unavailable'
  return (
    <View style={s.panel}>
      <Text style={s.heading}>Transaction history</Text>
      {q.isPending && <ActivityIndicator color={navy} style={{ alignSelf: 'center', marginVertical: 16 }} />}
      {q.isError && (
        <View style={s.error}>
          <Text style={s.warning}>
            {q.error.message.startsWith('Rate limited') ? q.error.message : 'Could not load history. Check your connection.'}
          </Text>
          <Pressable style={s.retry} accessibilityRole="button" onPress={refresh}>
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}
      {q.data && !q.isError && (
        <>
          {!q.data.rows.length && <Text style={s.note}>No trades reported.</Text>}
          {q.data.rows.map((t, i) => {
            const asset = assets.find((a) => a.symbol === t.symbol)
            const isExpanded = expanded === t.id
            const signature = t.signature
            return (
              <View key={t.id} style={[s.historyItem, i > 0 && s.divider]}>
                <Pressable
                  onPress={() => setExpanded(isExpanded ? null : t.id)}
                  style={s.historyRow}
                  accessibilityRole="button"
                >
                  <View style={s.historyLeft}>
                    {asset && <View style={s.historyLogo}><Text style={s.historyLogoText}>{asset.symbol[0]}</Text></View>}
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
                {isExpanded && (
                  <View style={s.historyDetails}>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Transaction ID</Text>
                      <Text selectable style={s.detailValue}>{t.id}</Text>
                    </View>
                    {signature && (
                      <>
                        <View style={s.detailRow}>
                          <Text style={s.detailLabel}>Signature</Text>
                          <Text selectable style={s.detailValue}>{signature}</Text>
                        </View>
                        <Pressable
                          style={s.explorerLink}
                          onPress={() => Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(signature)).catch(() => undefined)}
                        >
                          <Text style={s.explorerLinkText}>View on Solana Explorer ↗</Text>
                        </Pressable>
                      </>
                    )}
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Status</Text>
                      <Text style={s.detailValue}>{signature ? 'Confirmed' : 'Pending / Unavailable'}</Text>
                    </View>
                  </View>
                )}
              </View>
            )
          })}
          {q.data.next && (
            <Pressable style={s.loadMore} onPress={() => setCursor(q.data.next!)} accessibilityRole="button">
              <Text style={s.loadMoreText}>Load older trades</Text>
            </Pressable>
          )}
          {!!cursor && (
            <Pressable style={s.loadMore} onPress={() => setCursor('')} accessibilityRole="button">
              <Text style={s.loadMoreText}>Back to latest</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  )
}

export default function Portfolio({ assets, open }: Props) {
  const wallet = useMobileWallet().account?.address
  const client = useQueryClient()
  const [tab, setTab] = useState<'holdings' | 'history'>('holdings')
  const query = useQuery({
    queryKey: ['portfolio', wallet],
    enabled: !!wallet,
    queryFn: ({ signal }) => readPortfolio(wallet!, signal),
    retry: false,
    gcTime: 0,
  })
  function refresh() {
    if (!wallet || query.isFetching) return
    void query.refetch()
    void client.invalidateQueries({ queryKey: ['markets'] })
  }
  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.body}
      refreshControl={
        wallet ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} colors={[navy]} /> : undefined
      }
    >
      <Text style={s.title}>Portfolio</Text>
      {!wallet ? (
        <View style={s.panel}>
          <Text style={s.label}>See your holdings</Text>
          <Text style={s.note}>
            Connect a Solana wallet to view your xStocks, USDC and SOL. Viewing balances requires no signature.
          </Text>
          <Wallet />
        </View>
      ) : (
        <>
          <Text style={s.note}>
            Solana mainnet · {wallet.slice(0, 5)}…{wallet.slice(-5)}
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
          {query.isPending && (
            <ActivityIndicator style={{ marginTop: 48, alignSelf: 'center' }} accessibilityLabel="Loading balances" color={navy} />
          )}
          {query.isError && (
            <View style={s.panel}>
              <Text style={s.warning}>
                {query.error.message.startsWith('Rate limited')
                  ? query.error.message
                  : 'Could not refresh balances. Check your connection.'}
              </Text>
              <Pressable style={s.retry} accessibilityRole="button" onPress={refresh}>
                <Text style={s.retryText}>Try again</Text>
              </Pressable>
            </View>
          )}
          {query.data && (
            tab === 'holdings' ? (
              <Holdings key={wallet} assets={assets} open={open} data={query.data} failed={query.isError} />
            ) : (
              <History key={wallet} wallet={wallet} assets={assets} />
            )
          )}
        </>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EBEBEE' },
  body: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 36, gap: 12 },
  panel: { backgroundColor: 'white', borderRadius: 20, padding: 18, gap: 10 },
  title: { fontSize: 32, letterSpacing: -1, color: navy, fontWeight: '700' },
  heading: { fontSize: 20, fontWeight: '700', color: navy, marginTop: 8 },
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  summaryCol: { flex: 1, gap: 4 },
  summaryLabel: { fontSize: 13, color: muted, fontWeight: '600' },
  summaryValue: { fontSize: 22, fontWeight: '700', color: navy, fontVariant: ['tabular-nums'] },
  note: { fontSize: 13, lineHeight: 19, color: muted },
  label: { fontSize: 16, fontWeight: '600', color: navy },
  warning: { fontSize: 13, lineHeight: 19, color: '#9E454F' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  number: {
    color: navy,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  row: { gap: 4, minHeight: 52, justifyContent: 'center' },
  divider: { borderTopWidth: 1, borderColor: '#EBEBEE', paddingTop: 12 },
  details: { flex: 1, gap: 2 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: '#315FBD', fontSize: 13, textDecorationLine: 'underline' },
  retry: { backgroundColor: navy, borderRadius: 14, padding: 15 },
  retryText: { textAlign: 'center', color: 'white', fontWeight: '600' },
  tabs: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 4, marginTop: 4 },
  tab: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  tabActive: { backgroundColor: navy },
  tabText: { fontSize: 15, fontWeight: '600', color: muted },
  tabTextActive: { color: 'white' },
  error: { gap: 12 },
  // History styles
  historyItem: { gap: 0 },
  historyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  historyLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  historyLogo: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EBEBEE', alignItems: 'center', justifyContent: 'center' },
  historyLogoText: { fontSize: 14, fontWeight: '700', color: navy },
  historyInfo: { gap: 2 },
  historySymbol: { fontSize: 16, fontWeight: '600', color: navy },
  historyMeta: { fontSize: 13, color: muted },
  historyRight: { alignItems: 'flex-end', gap: 2, minWidth: 100 },
  historyDate: { fontSize: 13, color: muted, fontVariant: ['tabular-nums'] },
  expandHint: { fontSize: 11, color: muted },
  historyDetails: { paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderColor: '#EBEBEE', gap: 8, backgroundColor: '#FAFAFC' },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  detailLabel: { fontSize: 13, color: muted },
  detailValue: { fontSize: 13, fontWeight: '600', color: navy, flexShrink: 1, textAlign: 'right' },
  explorerLink: { alignSelf: 'flex-start', marginTop: 4 },
  explorerLinkText: { fontSize: 13, color: '#315FBD', textDecorationLine: 'underline' },
  loadMore: { paddingVertical: 12, alignItems: 'center', backgroundColor: 'white', borderRadius: 14, marginTop: 8 },
  loadMoreText: { fontSize: 14, fontWeight: '600', color: navy },
})