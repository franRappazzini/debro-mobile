import { useSession } from '../session'
import ManagedTrade from '../ManagedTrade'
import BottomSheet from '../BottomSheet'
import CompanyResearch from '../CompanyResearch'
import { Account, configured, SharedPortfolio } from '../Account'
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
import Trade from '../Trade'
import { fallback, markets, stale, usd, supported, cachedMarkets } from '../market'
import { navy, grey, red, green, s, Source, Logo, Badge, Icon } from '../components'
import wordmark from '../wordmark'

function ExpandableSection({
  title,
  children,
  initiallyExpanded = false,
}: {
  title: string
  children: React.ReactNode
  initiallyExpanded?: boolean
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded)
  return (
    <View style={s.section}>
      <Pressable onPress={() => setExpanded(!expanded)} style={s.sectionHeader} accessibilityRole="button">
        <View style={s.sectionTitleRow}>
          <Text style={s.sectionTitle}>{title}</Text>
          <Text style={s.sectionChevron}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>
      {expanded && <View style={s.sectionContent}>{children}</View>}
    </View>
  )
}

const storage = createMMKV({ id: 'debro.watch' })
const tabs = ['Markets', 'Portfolio', 'Futures', 'Settings'] as const
const icons = ['trending-up', 'wallet-outline', 'bar-chart-outline', 'settings-outline'] as const
export default function Index() {
  const [tab, setTab] = useState(0)
  const [search, setSearch] = useState('')
  const [favorites, setFavorites] = useState(() => storage.getString('symbols')?.split(',').filter(Boolean) ?? [])
  const [filter, setFilter] = useState(0)
  const [symbol, select] = useState('')
  const [side, trade] = useState<'buy' | 'sell' | null>(null)
  const { account } = useMobileWallet()
  const session = useSession()
  const native = !!session
  const key = session ? [session.scope, session.wallet, symbol, side].join('/') : (account?.address ?? 'guest')

  const q = useQuery({
    queryKey: ['markets'],
    queryFn: markets,
    initialData: cachedMarkets,
    initialDataUpdatedAt: 0,
    refetchInterval: 60000,
    staleTime: 30000,
  })
  const guest = q.data ?? fallback
  const assets = session?.markets?.map((a, i) => (a.price === null ? guest[i] : a)) ?? guest
  const available = (sym: string) => supported(sym) || !!assets.find((a) => a.symbol === sym)?.price

  const asset = assets.find((a) => a.symbol === symbol)
  const liked = favorites.includes(symbol)
  function toggle() {
    const next = liked ? favorites.filter((f) => f !== symbol) : [...favorites, symbol]
    storage.set('symbols', next.join(','))
    setFavorites(next)
  }
  function open(sym: string) {
    Keyboard.dismiss()
    select(sym)
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (side) trade(null)
      else if (symbol) select('')
      else if (tab) setTab(0)
      else return false
      return true
    })
    return () => sub.remove()
  }, [side, symbol, tab])
  const { refetch } = q
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch()
    })
    return () => sub.remove()
  }, [refetch])
  const [limit, setLimit] = useState(20)
  const rows = assets.filter(
    (a) =>
      (filter === 0 ||
        (filter === 1 ? a.kind === 'stock' : filter === 2 ? a.kind === 'etf' : favorites.includes(a.symbol))) &&
      (a.name + ' ' + a.symbol).toLowerCase().includes(search.trim().toLowerCase()),
  )
  const refresh = (
    <RefreshControl
      refreshing={q.isRefetching}
      onRefresh={() => {
        session?.refresh()
        void q.refetch()
      }}
    />
  )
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
      <View style={s.row}>
        <Logo asset={asset} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{asset.name}</Text>
          <Text style={s.sub}>
            {asset.kind === 'etf' ? 'ETF' : asset.kind === 'stock' ? 'Stock' : 'xStock'} · Solana
          </Text>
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
      {asset.sparkline || native || supported(symbol) ? (
        <Chart symbol={symbol} preview={asset.sparkline} />
      ) : (
        <Text style={s.sub}>Chart unavailable</Text>
      )}

      <Source />
      <CompanyResearch asset={asset} />
      <ExpandableSection title="Token Information" initiallyExpanded={false}>
        <View style={s.tokenInfo}>
          <View style={s.tokenRow}>
            <Text style={s.tokenLabel}>Verified mint</Text>
            <Text selectable style={s.tokenValue}>{asset.mint}</Text>
          </View>
          <View style={s.tokenRow}>
            <Text style={s.tokenLabel}>Standard</Text>
            <Text style={s.tokenValue}>Token-2022</Text>
          </View>
          <View style={s.tokenRow}>
            <Text style={s.tokenLabel}>Decimals</Text>
            <Text style={s.tokenValue}>8</Text>
          </View>
          <View style={s.tokenRow}>
            <Text style={s.tokenLabel}>Amounts</Text>
            <Text style={s.tokenValue}>Scaled (raw atoms)</Text>
          </View>
        </View>
      </ExpandableSection>
      {!session && supported(symbol) && !account && <Wallet />}
      <Text style={s.disclaimer}>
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
          placeholder={'Search xStocks and ETFs'}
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
          {['All', 'Stocks', 'ETFs', 'Watchlist'].map((name, i) => (
            <Pressable
              key={name}
              onPress={() => {
                setFilter(i)
                setLimit(20)
              }}
              style={{
                paddingHorizontal: 13,
                paddingVertical: 12,
                borderRadius: 24,
                backgroundColor: filter === i ? navy : 'white',
              }}
            >
              <Text style={{ fontWeight: '600', color: filter === i ? 'white' : navy }}>{name}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {error}
      {session?.failed && <Text style={s.sub}>DeBro prices unavailable · Showing last known or guest prices</Text>}
      {q.isLoading && <ActivityIndicator color={navy} />}
      <View style={[s.panel, { paddingVertical: 2, gap: 0 }]}>
        {rows.slice(0, limit).map((a, i) => (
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
              <Text style={[s.title, s.numbers]}>{available(a.symbol) ? usd(a.price) : 'Catalog'}</Text>
              {!available(a.symbol) ? (
                <Text style={s.sub}>View mint</Text>
              ) : a.price !== null && stale(a) ? (
                <Text style={{ color: red }}>Stale</Text>
              ) : (
                <Badge change={a.change} />
              )}
            </View>
          </Pressable>
        ))}
        {rows.length > limit && (
          <Pressable style={s.row} onPress={() => setLimit(limit + 20)}>
            <Text style={[s.title, { paddingVertical: 16 }]}>Show more · {rows.length - limit} remaining</Text>
          </Pressable>
        )}
        {!rows.length && (
          <Text style={[s.sub, { paddingVertical: 22 }]}>
            {filter === 3 && !favorites.length ? 'Star an asset to save it on this device.' : 'No matching assets.'}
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
      {configured && <Account />}
      {(!session || session.kind === 'external') && (
        <View style={s.panel}>
          <Text style={s.title}>External signer</Text>
          <Text style={s.sub}>Solana mainnet · Mobile Wallet Adapter</Text>
          <Wallet />
          <Text style={s.sub}>
            Disconnect to change wallets. Authorization lasts for this session. Your wallet keeps your keys.
          </Text>
        </View>
      )}
    </ScrollView>
  )
  return (
    <SafeAreaView style={[s.page, { paddingTop: 8 }]}>
      {asset ? (
        native ? (
          <>
            {detail}
            {!!session?.wallet && !side && (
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
            )}
            {side && (
              <BottomSheet key={key} label="order sheet" close={() => trade(null)}>
                <ManagedTrade key={key} asset={asset} side={side} close={() => trade(null)} />
              </BottomSheet>
            )}
          </>
        ) : side ? (
          <Trade key={key} symbol={symbol} side={side} onClose={() => trade(null)} />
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
          {tab === 0 ? (
            list
          ) : tab === 1 ? (
            session ? (
              <SharedPortfolio key={key} open={open} assets={assets} />
            ) : (
              <Portfolio assets={assets} open={open} />
            )
          ) : (
            settings
          )}
          <View style={[s.row, { backgroundColor: 'white', paddingVertical: 9 }]}>
            {tabs.map((name, i) => (
              <Pressable
                key={name}
                disabled={i === 2}
                onPress={() => setTab(i)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === i, disabled: i === 2 }}
                style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 46, opacity: i === 2 ? 0.45 : 1 }}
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
