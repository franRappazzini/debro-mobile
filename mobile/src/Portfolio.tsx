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
        <Text style={s.label}>xStocks value · USD</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.total}>
          {total ? usd(total) : 'Unavailable'}
        </Text>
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
      <Text style={s.heading}>Wallet balances</Text>
      <View style={s.panel}>
        {cash.map((b) => (
          <View key={b.symbol} style={s.line}>
            <Text style={s.label}>{b.symbol}</Text>
            <Text selectable style={s.number}>
              {b.amount ?? 'Unavailable'}
            </Text>
          </View>
        ))}
        <Text style={s.note}>
          Only AAPLx, NVDAx, TSLAx, SPYx and QQQx are covered. USDC and SOL are excluded from xStocks value.
        </Text>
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
            <Text style={s.note}>
              {b.amount === null ? 'Balance unavailable' : b.amount + ' tokens'}
              {b.amount !== null && b.spendableAtoms === '0' ? ' · Not spendable' : ''}
            </Text>
            {value && asset?.updatedAt && (
              <Text style={s.note}>Price as of {new Date(asset.updatedAt).toLocaleTimeString()}</Text>
            )}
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

export default function Portfolio({ assets, open }: Props) {
  const wallet = useMobileWallet().account?.address
  const client = useQueryClient()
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
          {query.isPending && (
            <ActivityIndicator style={{ marginTop: 48 }} accessibilityLabel="Loading balances" color={navy} />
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
          {query.data && <Holdings key={wallet} assets={assets} open={open} data={query.data} failed={query.isError} />}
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
  total: { fontSize: 34, fontWeight: '700', color: navy, fontVariant: ['tabular-nums'] },
  label: { fontSize: 16, fontWeight: '600', color: navy },
  note: { fontSize: 14, lineHeight: 20, color: muted },
  warning: { fontSize: 14, lineHeight: 20, color: '#924038' },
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
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: '#315FBD', fontSize: 14, textDecorationLine: 'underline' },
  retry: { backgroundColor: navy, borderRadius: 14, padding: 15 },
  retryText: { textAlign: 'center', color: 'white', fontWeight: '600' },
})
