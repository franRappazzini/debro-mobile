import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { type Asset, fallback, origin } from './market'
import { Logo, Source } from './components'
import { type Snapshot, subtotal, usd, valuation, verifiedSnapshot } from './portfolioMath'
import { Wallet } from './wallet'

type Props = { assets: Asset[]; open: (symbol: string) => void }
const navy = '#141B3D'
const muted = '#5D5F67'
const time = (stamp: number) =>
  new Date(stamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })

async function readPortfolio(wallet: string, signal: AbortSignal): Promise<Snapshot> {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel)
  const timeout = setTimeout(cancel, 14000)
  try {
    const response = await fetch(origin + '/api/portfolio?catalog=2&wallet=' + encodeURIComponent(wallet), {
      signal: controller.signal,
    })
    if (!response.ok)
      throw Error(response.status === 429 ? 'Rate limited. Try again in one minute.' : 'Balances unavailable.')
    return verifiedSnapshot(await response.json(), wallet, fallback, Date.now())
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}

function Holdings({ assets, open, data, failed }: Props & { data: Snapshot; failed: boolean }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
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
  const total = stale ? null : subtotal(positions.map((row) => row.value))
  return (
    <>
      <View style={s.summary}>
        <Text style={s.note}>xStocks value · USD</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.total}>
          {total ? usd(total) : 'Unavailable'}
        </Text>
        {stale ? (
          <Text accessibilityLiveRegion="polite" style={s.warning}>
            Last known balances · Pull down to refresh
          </Text>
        ) : !total ? (
          <Text style={s.warning}>A balance or recent price is unavailable.</Text>
        ) : null}
        <Text style={s.note}>Balances at {time(data.updatedAt)}</Text>
        <Source compact />
      </View>
      <Text accessibilityRole="header" style={s.heading}>
        Holdings
      </Text>
      <View style={s.panel}>
        {positions.length === 0 && (
          <View style={s.line}>
            <Ionicons name="bar-chart-outline" size={23} color={muted} />
            <Text style={[s.note, s.fill]}>
              {stale
                ? 'No holdings in the last snapshot.'
                : 'No supported xStocks yet. Explore stocks and ETFs in Markets.'}
            </Text>
          </View>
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
              {asset && <Logo asset={asset} />}
              <View style={s.fill}>
                <View style={s.line}>
                  <Text style={s.label}>{b.symbol}</Text>
                  <Text style={s.number}>{value ? usd(value) : 'Unavailable'}</Text>
                </View>
                <Text style={s.note}>
                  {b.amount === null
                    ? 'Balance unavailable'
                    : (b.amount === '0' && b.atoms !== '0' ? '<0.00000001' : b.amount) + ' tokens'}
                </Text>
                {b.amount !== null && b.atoms !== '0' && b.spendableAtoms === '0' && (
                  <Text style={s.warning}>Unavailable to sell</Text>
                )}
                {value && asset?.updatedAt && <Text style={s.note}>Price at {time(asset.updatedAt)}</Text>}
              </View>
              <Ionicons name="chevron-forward" color={muted} size={17} />
            </View>
          </Pressable>
        ))}
      </View>
      <Text accessibilityRole="header" style={s.heading}>
        Wallet balances
      </Text>
      <View style={s.panel}>
        {cash.map((b, i) => (
          <View key={b.symbol} style={[s.line, i > 0 && s.divider]}>
            <Text style={s.label}>{b.symbol}</Text>
            <Text selectable style={s.number}>
              {b.amount ?? 'Unavailable'}
            </Text>
          </View>
        ))}
      </View>
      <Text style={s.note}>
        USDC and SOL are excluded from xStocks value. Only associated token accounts and native SOL are shown. DeBro
        checks spendable balances again before trading.
      </Text>
      <Text style={s.note}>Confirmed on Solana · Slot {data.slot}</Text>
    </>
  )
}

export default function Portfolio({ assets, open }: Props) {
  const wallet = useMobileWallet().account?.address
  const client = useQueryClient()
  const [active, setActive] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => subscription.remove()
  }, [])
  const query = useQuery({
    queryKey: ['portfolio', wallet],
    enabled: !!wallet && active,
    queryFn: ({ signal }) => readPortfolio(wallet!, signal),
    retry: false,
    refetchInterval: (state) => (state.state.error ? false : 25000),
    gcTime: 0,
  })
  const [manual, setManual] = useState(false)
  async function refresh() {
    if (!wallet || query.isFetching) return
    setManual(true)
    try {
      await Promise.all([query.refetch(), client.invalidateQueries({ queryKey: ['markets'] })])
    } finally {
      setManual(false)
    }
  }
  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.body}
      refreshControl={wallet ? <RefreshControl refreshing={manual} onRefresh={refresh} colors={[navy]} /> : undefined}
    >
      <View style={s.line}>
        <Text accessibilityRole="header" style={s.title}>
          Portfolio
        </Text>
        {wallet && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh balances"
            onPress={refresh}
            disabled={query.isFetching}
            style={s.refresher}
          >
            {query.isFetching ? (
              <ActivityIndicator color={navy} />
            ) : (
              <Ionicons name="refresh-outline" size={22} color={navy} />
            )}
          </Pressable>
        )}
      </View>
      {!wallet ? (
        <View style={s.guest}>
          <Ionicons name="wallet-outline" size={38} color={navy} />
          <Text style={s.heading}>See your holdings</Text>
          <Text style={s.note}>
            Connect your Solana wallet to view xStocks, USDC and SOL. Checking balances requires no signature.
          </Text>
          <Wallet />
        </View>
      ) : (
        <>
          <Text style={s.note}>
            Solana mainnet · {wallet.slice(0, 5)}…{wallet.slice(-5)}
          </Text>
          {query.isPending && <Text style={s.note}>Checking on-chain balances…</Text>}
          {query.isError && (
            <Pressable style={s.panel} accessibilityRole="button" onPress={refresh}>
              <Text style={s.warning}>
                {query.error.message.startsWith('Rate limited')
                  ? query.error.message
                  : 'Balances could not refresh. Tap to retry.'}
              </Text>
            </Pressable>
          )}
          {query.data && <Holdings key={wallet} assets={assets} open={open} data={query.data} failed={query.isError} />}
        </>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EBEBEE' },
  body: { paddingHorizontal: 18, paddingBottom: 32, gap: 10 },
  panel: { backgroundColor: 'white', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  guest: { padding: 20, gap: 16, backgroundColor: 'white', borderRadius: 12, marginTop: 12 },
  summary: { gap: 4, alignItems: 'center', paddingVertical: 14, backgroundColor: 'white', borderRadius: 12 },
  title: { fontSize: 31, letterSpacing: -1.1, fontFamily: 'Inter_700Bold', color: navy },
  heading: { fontSize: 18, fontFamily: 'Inter_700Bold', color: navy, marginTop: 5 },
  total: { fontSize: 35, fontFamily: 'Inter_700Bold', color: navy, fontVariant: ['tabular-nums'], maxWidth: '94%' },
  label: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: navy },
  note: { fontSize: 13, lineHeight: 19, color: muted },
  warning: { fontSize: 13, lineHeight: 19, color: '#924038' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fill: { flex: 1 },
  number: {
    color: navy,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  row: { minHeight: 52, justifyContent: 'center' },
  divider: { borderTopWidth: 1, borderColor: '#EBEBEE', paddingTop: 12 },
  refresher: { height: 48, width: 48, alignItems: 'center', justifyContent: 'center' },
})
