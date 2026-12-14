import { useEffect, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  BackHandler,
  AppState,
  Keyboard,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { createMMKV } from 'react-native-mmkv'
import { SvgXml } from 'react-native-svg'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Wallet } from '../wallet'
import Portfolio from '../Portfolio'
import Chart from '../Chart'
import Scanner from '../Scanner'
import Trade from '../Trade'
import { fallback, markets, stale, usd } from '../market'
import { navy, grey, red, green, s, Source, Logo, Badge, Icon } from '../components'
import wordmark from '../wordmark'
const storage = createMMKV({ id: 'debro.watch' })
const tabs = ['Markets', 'Portfolio', 'Settings'] as const
const icons = ['trending-up', 'wallet-outline', 'settings-outline'] as const
export default function Index() {
  const [tab, setTab] = useState(0)
  const [search, setSearch] = useState('')
  const [favorites, setFavorites] = useState(() => storage.getString('symbols')?.split(',').filter(Boolean) ?? [])
  const [saved, setSaved] = useState(false)
  const [symbol, select] = useState('')
  const [scan, setScan] = useState(false)
  const [verified, setVerified] = useState(false)
  const [side, trade] = useState<'buy' | 'sell' | null>(null)
  const { account } = useMobileWallet()
  const q = useQuery({ queryKey: ['markets'], queryFn: markets, refetchInterval: 60000, staleTime: 30000 })
  const assets = q.data ?? fallback
  const asset = assets.find((a) => a.symbol === symbol)
  const liked = favorites.includes(symbol)
  function toggle() {
    const next = liked ? favorites.filter((f) => f !== symbol) : [...favorites, symbol]
    storage.set('symbols', next.join(','))
    setFavorites(next)
  }
  function open(sym: string) {
    Keyboard.dismiss()
    setVerified(scan)
    setScan(false)
    select(sym)
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (side) trade(null)
      else if (scan) setScan(false)
      else if (symbol) select('')
      else if (tab) setTab(0)
      else return false
      return true
    })
    return () => sub.remove()
  }, [side, scan, symbol, tab])
  const { refetch } = q
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch()
    })
    return () => sub.remove()
  }, [refetch])
  const rows = assets.filter(
    (a) =>
      (!saved || favorites.includes(a.symbol)) &&
      (a.name + ' ' + a.symbol).toLowerCase().includes(search.trim().toLowerCase()),
  )
  const refresh = <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
  const error = q.isError ? (
    <Pressable onPress={() => q.refetch()} style={s.panel}>
      <Text style={{ color: red }}>
        {q.error.message.includes('Rate limited') ? q.error.message : 'Prices could not refresh. Tap to retry.'}
      </Text>
    </Pressable>
  ) : null
  const times = assets.flatMap((a) => (a.updatedAt ? [a.updatedAt] : []))
  const stamp = (time: number) =>
    new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const detail = asset && (
    <ScrollView key={asset.symbol} contentContainerStyle={s.pad} refreshControl={refresh}>
      <View style={s.spread}>
        <Icon name="chevron-back" label="Back" press={() => select('')} />
        <Text style={s.title}>{asset.symbol}</Text>
        <Icon
          label={liked ? 'Remove from watchlist' : 'Add to watchlist'}
          name={liked ? 'star' : 'star-outline'}
          press={toggle}
        />
      </View>
      {verified && <Text style={{ color: green, fontWeight: '600' }}>QR matched the verified mint</Text>}
      <View style={s.row}>
        <Logo asset={asset} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{asset.name}</Text>
          <Text style={s.sub}>xStock · Solana</Text>
        </View>
      </View>
      <View style={s.spread}>
        <Text style={s.h1}>{usd(asset.price)}</Text>
        <View style={s.row}>
          <Text style={s.sub}>24h</Text>
          <Badge change={asset.change} />
        </View>
      </View>
      {asset.updatedAt && (
        <Text style={s.sub}>
          {stale(asset) ? 'Stale · ' : ''}
          {stamp(asset.updatedAt)} · USD
        </Text>
      )}
      {error}
      <Chart symbol={symbol} />
      <Source />
      <View style={s.panel}>
        <Text style={s.title}>Verified mint</Text>
        <Text selectable style={s.sub}>
          {asset.mint}
        </Text>
        <Text style={s.sub}>Token-2022 · 8 decimals · Scaled amounts</Text>
      </View>
      {!account && <Wallet />}
      <Text style={s.sub}>
        Tokenized exposure carries issuer and liquidity risk. Check your eligibility before trading. Route prices may
        differ from the chart.
      </Text>
    </ScrollView>
  )
  const list = (
    <ScrollView
      contentContainerStyle={[s.pad, { gap: 10 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={refresh}
    >
      <View style={s.spread}>
        <SvgXml xml={wordmark} width={116} height={28} />
        <Icon name="qr-code-outline" label="Scan mint QR" press={() => setScan(true)} />
      </View>
      <View style={s.spread}>
        <Text style={s.h1}>Markets</Text>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.sub}>
            {times.length
              ? 'USD · ' +
                new Date(Math.min(...times)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
              : 'Solana · USD'}
          </Text>
          <Source compact />
        </View>
      </View>
      <View style={[s.row, { backgroundColor: 'white', borderRadius: 16, paddingHorizontal: 14 }]}>
        <Ionicons name="search-outline" size={21} color={grey} />
        <TextInput
          accessibilityLabel="Search assets"
          placeholder="Search xStocks and ETFs"
          placeholderTextColor={grey}
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
          style={s.field}
        />
        {!!search && <Icon label="Clear" name="close" press={() => setSearch('')} />}
      </View>
      <View style={s.spread}>
        <View style={s.row}>
          {['All assets', 'Watchlist'].map((name, i) => (
            <Pressable
              key={name}
              onPress={() => setSaved(!!i)}
              style={{
                paddingHorizontal: 13,
                paddingVertical: 12,
                borderRadius: 24,
                backgroundColor: saved === !!i ? navy : 'white',
              }}
            >
              <Text style={{ fontWeight: '600', color: saved === !!i ? 'white' : navy }}>{name}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.sub}>Price / 24h</Text>
      </View>
      {error}
      {q.isLoading && <ActivityIndicator color={navy} />}
      <View style={[s.panel, { paddingVertical: 2, gap: 0 }]}>
        {rows.map((a, i) => (
          <Pressable
            key={a.symbol}
            accessibilityRole="button"
            onPress={() => open(a.symbol)}
            style={({ pressed }) => [
              s.row,
              { paddingVertical: 9, opacity: pressed ? 0.6 : 1, borderTopWidth: i ? 1 : 0, borderColor: '#EEEEF1' },
            ]}
          >
            <Logo asset={a} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>
                {a.symbol}
                {favorites.includes(a.symbol) ? ' ★' : ''}
              </Text>
              <Text style={s.sub} numberOfLines={1}>
                {a.name}
              </Text>
            </View>
            <View style={{ gap: 3, alignItems: 'flex-end' }}>
              <Text style={[s.title, s.numbers]}>{usd(a.price)}</Text>
              {a.price !== null && stale(a) ? <Text style={{ color: red }}>Stale</Text> : <Badge change={a.change} />}
            </View>
          </Pressable>
        ))}
        {!rows.length && (
          <Text style={[s.sub, { paddingVertical: 22 }]}>
            {saved && !favorites.length ? 'Star an asset to save it on this device.' : 'No matching assets.'}
          </Text>
        )}
      </View>
      {!!times.length && (
        <Text style={[s.sub, { textAlign: 'center' }]}>As of {stamp(Math.min(...times))} · Pull to refresh</Text>
      )}
    </ScrollView>
  )
  const settings = (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.h1}>Settings</Text>
      <View style={s.panel}>
        <Text style={s.title}>Wallet</Text>
        <Text style={s.sub}>Solana mainnet · Mobile Wallet Adapter</Text>
        <Wallet />
        <Text style={s.sub}>
          Disconnect before switching accounts. Authorization lasts for this session. Your wallet keeps your keys.
        </Text>
      </View>
      <View style={s.panel}>
        <Text style={s.title}>Data and privacy</Text>
        <Text style={s.sub}>
          DeBro sends your public address to its API for balances and order checks. Your watchlist stays here. Camera
          frames stay on this device.
        </Text>
        <Text style={s.sub}>DeBro 1.0 · Jupiter swaps · CoinGecko markets</Text>
        <Source />
      </View>
    </ScrollView>
  )
  return (
    <SafeAreaView style={[s.page, { paddingTop: 8 }]}>
      {scan ? (
        <Scanner close={() => setScan(false)} open={open} />
      ) : asset ? (
        side ? (
          <Trade key={account?.address ?? 'guest'} symbol={symbol} side={side} onClose={() => trade(null)} />
        ) : (
          <>
            {detail}
            <View style={[s.row, { paddingHorizontal: 18, paddingVertical: 10 }]}>
              {(['buy', 'sell'] as const).map((t) => (
                <Pressable
                  key={t}
                  style={[s.action, { flex: 1, backgroundColor: t === 'buy' ? green : red }]}
                  onPress={() => trade(t)}
                >
                  <Text style={s.label}>
                    {t === 'buy' ? 'Buy' : 'Sell'} {asset.symbol}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )
      ) : (
        <>
          {tab === 0 ? list : tab === 1 ? <Portfolio assets={assets} open={open} /> : settings}
          <View style={[s.row, { backgroundColor: 'white', paddingVertical: 9 }]}>
            {tabs.map((name, i) => (
              <Pressable
                key={name}
                onPress={() => setTab(i)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === i }}
                style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 46 }}
              >
                <Ionicons name={icons[i]} size={24} color={i === tab ? navy : grey} />
                <Text style={{ color: i === tab ? navy : grey, fontWeight: i === tab ? '700' : '400', fontSize: 12 }}>
                  {name}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SafeAreaView>
  )
}
