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
