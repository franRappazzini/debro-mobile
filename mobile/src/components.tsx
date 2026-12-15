import { Image, Linking, Pressable, StyleSheet, Text, View, Alert } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import type { Asset } from './market'
export const navy = '#141B3D',
  grey = '#5D5F67',
  bg = '#EBEBEE',
  green = '#32674D',
  red = '#9E454F'
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: bg },
  pad: { paddingHorizontal: 18, paddingBottom: 24, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  h1: { fontSize: 31, fontWeight: '700', letterSpacing: -1.1, color: navy },
  title: { fontSize: 17, fontWeight: '700', color: navy },
  sub: { fontSize: 13, lineHeight: 19, color: grey },
  panel: { backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 10 },
  field: { flex: 1, minHeight: 48, fontSize: 16, color: navy, paddingVertical: 8 },
  icon: {
    height: 46,
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 23,
    backgroundColor: 'white',
  },
  action: {
    minHeight: 50,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    backgroundColor: navy,
  },
  label: { color: 'white', fontWeight: '700', fontSize: 16 },
  numbers: { fontVariant: ['tabular-nums'] },
  // Portfolio styles
  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  summaryCol: { flex: 1, gap: 4 },
  summaryLabel: { fontSize: 13, color: grey, fontWeight: '600' },
  summaryValue: { fontSize: 22, fontWeight: '700', color: navy, fontVariant: ['tabular-nums'] },
  heading: { fontSize: 20, fontWeight: '700', color: navy, marginTop: 8 },
  note: { fontSize: 13, lineHeight: 19, color: grey },
  warning: { fontSize: 13, lineHeight: 19, color: red },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  number: {
    color: navy,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  divider: { borderTopWidth: 1, borderColor: '#EBEBEE', paddingTop: 12 },
  details: { flex: 1, gap: 2 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: '#315FBD', fontSize: 13, textDecorationLine: 'underline' },
  retry: { backgroundColor: navy, borderRadius: 14, padding: 15 },
  retryText: { textAlign: 'center', color: 'white', fontWeight: '600' },
  tabs: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 4, marginTop: 4 },
  tab: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  tabActive: { backgroundColor: navy },
  tabText: { fontSize: 15, fontWeight: '600', color: grey },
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
  historyMeta: { fontSize: 13, color: grey },
  historyRight: { alignItems: 'flex-end', gap: 2, minWidth: 100 },
  historyDate: { fontSize: 13, color: grey, fontVariant: ['tabular-nums'] },
  expandHint: { fontSize: 11, color: grey },
  historyDetails: { paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderColor: '#EBEBEE', gap: 8, backgroundColor: '#FAFAFC' },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  detailLabel: { fontSize: 13, color: grey },
  detailValue: { fontSize: 13, fontWeight: '600', color: navy, flexShrink: 1, textAlign: 'right' },
  explorerLink: { alignSelf: 'flex-start', marginTop: 4 },
  explorerLinkText: { fontSize: 13, color: '#315FBD', textDecorationLine: 'underline' },
  loadMore: { paddingVertical: 12, alignItems: 'center', backgroundColor: 'white', borderRadius: 14, marginTop: 8 },
  loadMoreText: { fontSize: 14, fontWeight: '600', color: navy },
  holdingSymbol: { fontSize: 16, fontWeight: '600', color: navy },
  holdingValue: { fontSize: 16, fontWeight: '600', color: navy, fontVariant: ['tabular-nums'], textAlign: 'right' },
  // CompanyResearch / ExpandableSection styles
  researchHeader: { gap: 4 },
  researchTitle: { fontSize: 20, fontWeight: '700', color: navy },
  researchSubtitle: { fontSize: 13, color: grey },
  modeTabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8, marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  gridItem: { width: '48%', minWidth: 140, gap: 2 },
  gridLabel: { fontSize: 11, color: grey, fontWeight: '600' },
  gridValue: { fontSize: 16, fontWeight: '700', color: navy },
  gridPeriod: { fontSize: 11, color: grey },
  section: { marginTop: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: navy },
  sectionChevron: { fontSize: 12, color: grey, fontWeight: '600' },
  sectionContent: { marginTop: 8, gap: 8 },
  metricRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  metricLabel: { fontSize: 14, color: navy, flexShrink: 1 },
  metricPeriod: { fontSize: 11, color: grey },
  metricValue: { fontSize: 14, fontWeight: '600', color: navy, textAlign: 'right', flexShrink: 1 },
  filingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderColor: '#EBEBEE' },
  filingInfo: { gap: 2 },
  filingForm: { fontSize: 14, fontWeight: '600', color: navy },
  filingDate: { fontSize: 12, color: grey },
  filingLink: { fontSize: 13, color: '#315FBD', textDecorationLine: 'underline' },
  attribution: { fontSize: 12, color: grey, marginTop: 12 },
  // Asset Detail styles
  tokenInfo: { gap: 8 },
  tokenRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tokenLabel: { fontSize: 14, color: grey, fontWeight: '600' },
  tokenValue: { fontSize: 14, fontWeight: '600', color: navy, fontFamily: 'monospace', flexShrink: 1 },
  disclaimer: { fontSize: 13, lineHeight: 19, color: grey, marginTop: 8 },
})
export function Icon({
  name,
  label,
  press,
}: {
  name: React.ComponentProps<typeof Ionicons>['name']
  label: string
  press: () => void
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} style={s.icon}>
      <Ionicons name={name} color={navy} size={23} />
    </Pressable>
  )
}
export function Source({ compact = false }: { compact?: boolean }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() =>
        Linking.openURL('https://www.coingecko.com/en/api').catch(() => Alert.alert('Browser unavailable'))
      }
      hitSlop={compact ? 10 : 0}
      style={{ alignSelf: 'center', paddingVertical: compact ? 1 : 13 }}
    >
      <Text style={[s.sub, { textDecorationLine: 'underline' }]}>Powered by CoinGecko API</Text>
    </Pressable>
  )
}
export function Badge({ change }: { change: number | null }) {
  return (
    <View
      style={{
        alignSelf: 'flex-end',
        backgroundColor: change === null ? bg : change < 0 ? '#F2DFE1' : '#D8EBE0',
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Text style={{ fontSize: 13, fontWeight: '600', color: change === null ? grey : change < 0 ? red : green }}>
        {change === null ? '—' : (change > 0 ? '+' : '') + change.toFixed(2) + '%'}
      </Text>
    </View>
  )
}
export function Logo({ asset }: { asset: Asset }) {
  return (
    <View style={[s.icon, { width: 40, height: 40, backgroundColor: bg, overflow: 'hidden' }]}>
      <Text style={s.title}>{asset.symbol[0]}</Text>
      {asset.image && <Image source={{ uri: asset.image }} style={StyleSheet.absoluteFill} />}
    </View>
  )
}
