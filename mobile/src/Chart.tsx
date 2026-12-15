import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import Svg, { Path, Line, Defs, LinearGradient, Stop, Circle } from 'react-native-svg'
import { cachedHistory, history, supported, usd, type Point } from './market'
import { assetHistory, integrationOrigin, PlatformError } from './platform'
import { useSession } from './session'
import catalog from './catalog.json'
import { s, navy, grey, green, red, bg } from './components'

export default function Chart({ symbol, preview }: { symbol: string; preview?: number[] }) {
  const session = useSession()
  const [range, setRange] = useState(7)
  const asset = catalog.find((item) => item.symbol === symbol)
  const native = !!session?.ready && !!integrationOrigin && !!asset
  const enabled = native || supported(symbol)
  const q = useQuery({
    queryKey: native
      ? ['asset-history', session!.id, session!.scope, symbol, range, 'integration']
      : ['history', symbol, range],
    queryFn: async ({ signal }) => {
      if (native) return assetHistory(await session!.client(signal, true), asset!, range)
      return history(symbol, range)
    },
    initialData: native ? undefined : () => cachedHistory(symbol, range),
    initialDataUpdatedAt: 0,
    enabled,
    gcTime: native ? 300000 : 86400000,
    staleTime: 120000,
  })
  const previewValues = preview && preview.length >= 2 ? preview : null
  const failure = (() => {
    const error = q.error
    if (error instanceof PlatformError) {
      if (error.status === 401) return ' · sign in again'
      if (error.status === 429) return ' · rate limited, retry shortly'
      return error.code ? ` · ${error.code}` : ''
    }
    if (error instanceof Error && /^[A-Za-z][A-Za-z ]{2,39}$/.test(error.message)) return ' · ' + error.message
    return ''
  })()
  if (!enabled)
    return (
      <View style={s.panel}>
        <Text style={s.title}>Token price</Text>
        {previewValues ? (
          <>
            <PreviewPlot values={previewValues} />
            <Text style={s.sub}>7-day price preview · Detailed chart requires DeBro sign-in</Text>
          </>
        ) : (
          <Text style={s.sub}>Chart unavailable</Text>
        )}
      </View>
    )
  return (
    <View style={s.panel}>
      <View style={s.spread}>
        <Text style={s.title}>Token price</Text>
        <View style={s.row}>
          {[1, 7, 30].map((n) => (
            <Pressable
              key={n}
              onPress={() => setRange(n)}
              accessibilityRole="button"
              accessibilityLabel={`${n} day price history`}
              accessibilityState={{ selected: n === range }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 12,
                backgroundColor: n === range ? navy : bg,
                borderRadius: 12,
              }}
            >
              <Text style={{ fontWeight: '600', color: n === range ? 'white' : grey }}>{n}D</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {q.data && q.isError && <Text style={{ color: red }}>Saved history · Refresh failed</Text>}
      {q.data ? (
        <Plot key={range} points={q.data} />
      ) : q.isLoading ? (
        previewValues ? (
          <>
            <PreviewPlot values={previewValues} />
            <Text style={s.sub}>7-day price preview · Loading detailed history…</Text>
          </>
        ) : (
          <ActivityIndicator color={navy} style={{ height: 180 }} />
        )
      ) : previewValues ? (
        <>
          <PreviewPlot values={previewValues} />
          <Pressable onPress={() => q.refetch()} style={{ paddingVertical: 8 }} accessibilityRole="button">
            <Text style={{ color: red }}>Detailed history unavailable{failure} · Tap to retry</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={() => q.refetch()} style={{ paddingVertical: 36 }} accessibilityRole="button">
          <Text style={s.sub}>History unavailable · Tap to retry</Text>
        </Pressable>
      )}
    </View>
  )
}

function Plot({ points }: { points: Point[] }) {
  const [width, setWidth] = useState(280)
  const [now] = useState(() => Date.now())
  const [cursor, setCursor] = useState<number | null>(null)
  const last = points[points.length - 1],
    first = points[0]
  const prices = points.map((p) => p[1]),
    low = Math.min(...prices),
    high = Math.max(...prices)
  const color = last[1] >= first[1] ? green : red
  const x = (p: Point) => 4 + ((width - 8) * (p[0] - first[0])) / (last[0] - first[0] || 1)
  const y = (p: Point) => (high === low ? 68 : 130 - (122 * (p[1] - low)) / (high - low))
  const path = points.map((p, i) => (i ? 'L' : 'M') + x(p).toFixed(1) + ' ' + y(p).toFixed(1)).join(' ')
  const selected =
    cursor === null ? last : points.reduce((a, b) => (Math.abs(x(a) - cursor) < Math.abs(x(b) - cursor) ? a : b))
  const date = (p: Point) =>
    new Date(p[0]).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <View style={{ gap: 6 }}>
      <View style={s.spread}>
        <Text style={[s.title, s.numbers]}>{usd(selected[1])}</Text>
        <Text style={s.sub}>{date(selected)}</Text>
      </View>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => setCursor(e.nativeEvent.locationX)}
        onResponderMove={(e) => setCursor(e.nativeEvent.locationX)}
        onResponderTerminate={() => setCursor(null)}
      >
        <Svg pointerEvents="none" width={width} height={140}>
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.19} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[8, 69, 130].map((v) => (
            <Line key={v} x1={0} x2={width} y1={v} y2={v} stroke="#E3E4EA" strokeDasharray="4 4" />
          ))}
          <Path d={path + ' L' + (width - 4) + ' 140 L4 140 Z'} fill="url(#fade)" />
          <Path d={path} stroke={color} strokeWidth={2.2} strokeLinejoin="round" fill="none" />
          <Line x1={x(selected)} x2={x(selected)} y1={0} y2={136} stroke={color} opacity={0.35} />
          <Circle cx={x(selected)} cy={y(selected)} r={4} fill={color} />
        </Svg>
      </View>
      <View style={s.spread}>
        <Text style={s.sub}>Low {usd(low)}</Text>
        <Text style={s.sub}>High {usd(high)}</Text>
      </View>
      {now - last[0] > 7200000 && <Text style={{ color: red }}>Delayed history</Text>}
    </View>
  )
}

function PreviewPlot({ values }: { values: number[] }) {
  const low = Math.min(...values),
    high = Math.max(...values)
  const path = values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        ((i * 280) / (values.length - 1)).toFixed(1) +
        ',' +
        (90 - (80 * (v - low)) / (high - low || 1)).toFixed(1),
    )
    .join(' ')
  return (
    <View style={{ gap: 6 }}>
      <Svg viewBox="0 0 280 100" width="100%" height={112}>
        <Path d={path} stroke={navy} strokeWidth={2} fill="none" />
      </Svg>
      <Text style={s.sub}>
        7-day range {usd(low)}–{usd(high)}
      </Text>
    </View>
  )
}

export function Sparkline({ values }: { values: number[] }) {
  return (
    <View style={s.panel}>
      <Text style={s.title}>7-day token price</Text>
      <PreviewPlot values={values} />
    </View>
  )
}
