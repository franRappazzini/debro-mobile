import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import Svg, { Path, Line, Defs, LinearGradient, Stop, Circle } from 'react-native-svg'
import { cachedHistory, history, usd, type Point } from './market'
import { s, navy, grey, green, red, bg } from './components'

export default function Chart({ symbol }: { symbol: string }) {
  const [range, setRange] = useState(7)
  const q = useQuery({
    queryKey: ['history', symbol, range],
    queryFn: () => history(symbol, range),
    initialData: () => cachedHistory(symbol, range),
    initialDataUpdatedAt: 0,
    staleTime: 120000,
  })
  return (
    <View style={s.panel}>
      <View style={s.spread}>
        <Text style={s.title}>Token price</Text>
        <View style={s.row}>
          {[1, 7, 30].map((n) => (
            <Pressable
              key={n}
              onPress={() => setRange(n)}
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
      {q.isLoading ? (
        <ActivityIndicator color={navy} style={{ height: 180 }} />
      ) : q.data ? (
        <Plot key={range} points={q.data} />
      ) : (
        <Pressable onPress={() => q.refetch()} style={{ paddingVertical: 36 }}>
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
  const x = (p: Point) => 4 + ((width - 8) * (p[0] - first[0])) / (last[0] - first[0])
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

export function Sparkline({ values }: { values: number[] }) {
  const low = Math.min(...values),
    high = Math.max(...values)
  const path = values
    .map(
      (v, i) => (i ? 'L' : 'M') + (i * 280) / (values.length - 1) + ',' + (90 - (80 * (v - low)) / (high - low || 1)),
    )
    .join(' ')
  return (
    <View style={s.panel}>
      <Text style={s.title}>7-day token price</Text>
      <Svg viewBox="0 0 280 100" width="100%" height={112}>
        <Path d={path} stroke={navy} strokeWidth={2} fill="none" />
      </Svg>
      <Text style={s.sub}>
        {usd(low)}–{usd(high)}
      </Text>
    </View>
  )
}
