import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useSession } from './session'
import { integrationOrigin } from './platform'
import {
  formatResearchDate,
  formatResearchValue,
  latestPeriodPoints,
  latestSeriesPoint,
  parseResearch,
  periodLabel,
  researchIncomeMetrics,
  researchMetricLabels,
  researchOverviewMetrics,
  researchStatusMessage,
  type Research as ResearchData,
  type ResearchMode,
} from './research'
import { bg, navy, red, s } from './components'
import type { Asset } from './market'

const modeLabels: Record<ResearchMode, string> = { annual: 'Annual', quarterly: 'Quarterly', ttm: 'TTM' }

function Retry({ label, press, busy }: { label: string; press: () => void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={press}
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <Text style={{ color: navy, fontWeight: '700' }}>{busy ? 'Refreshing…' : label}</Text>
    </Pressable>
  )
}

function Body({
  research,
  mode,
  select,
  retry,
  busy,
}: {
  research: ResearchData
  mode: ResearchMode
  select: (mode: ResearchMode) => void
  retry: () => void
  busy: boolean
}) {
  const identity = [research.ticker, research.exchange, research.cik ? `CIK ${research.cik}` : null]
    .filter(Boolean)
    .join(' · ')
  const hasFundamentals =
    (research.status === 'available' || research.status === 'stale') &&
    !!research.modes &&
    research.availableModes.length > 0
  return (
    <>
      <Text style={s.title}>{research.issuerName ?? 'Issuer unavailable'}</Text>
      {!!identity && <Text style={s.sub}>{identity}</Text>}
      {research.stale && <Text style={{ color: red }}>Stale snapshot · Refresh before relying on this data.</Text>}
      {!hasFundamentals ? (
        <>
          <Text style={s.sub}>{researchStatusMessage(research)}</Text>
          <Retry label="Refresh research" press={retry} busy={busy} />
        </>
      ) : (
        <>
          <View style={s.row}>
            {research.availableModes.map((candidate) => {
              const active = candidate === mode
              return (
                <Pressable
                  key={candidate}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => select(candidate)}
                  style={{
                    paddingHorizontal: 13,
                    paddingVertical: 10,
                    borderRadius: 14,
                    backgroundColor: active ? navy : bg,
                  }}
                >
                  <Text style={{ fontWeight: '700', color: active ? 'white' : navy }}>{modeLabels[candidate]}</Text>
                </Pressable>
              )
            })}
          </View>
          <KeyMetrics research={research} mode={mode} />
          <IncomeRows research={research} mode={mode} />
        </>
      )}
      {research.filings.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.title}>Recent SEC filings</Text>
          {research.filings.slice(0, 5).map((filing) => (
            <Pressable
              key={filing.accession}
              accessibilityRole="link"
              accessibilityLabel={`Open ${filing.form} filed ${filing.filingDate} on SEC.gov`}
              onPress={() => void Linking.openURL(filing.url).catch(() => undefined)}
              style={{ paddingVertical: 8 }}
            >
              <Text style={s.title}>
                {filing.form} · {filing.filingDate}
              </Text>
              <Text style={s.sub}>{filing.reportDate ? `Period ${filing.reportDate} · ` : ''}Open on SEC.gov ↗</Text>
            </Pressable>
          ))}
        </View>
      )}
      {research.filingsStatus && !['available', 'stale'].includes(research.filingsStatus) && (
        <Text style={s.sub}>SEC filings are being prepared.</Text>
      )}
      {(research.asOf || research.fetchedAt) && (
        <Text style={s.sub}>
          {[
            research.asOf ? `Fiscal data as of ${research.asOf}` : null,
            research.fetchedAt ? 'SEC EDGAR snapshot' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}
    </>
  )
}

function KeyMetrics({ research, mode }: { research: ResearchData; mode: ResearchMode }) {
  const latest = latestPeriodPoints(research, mode)
  if (!latest) return null
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.title}>Key metrics</Text>
      <Text style={s.sub}>
        Latest period {periodLabel(latest.period)} · {formatResearchDate(latest.period.end)}
      </Text>
      {researchOverviewMetrics.map((metric) => {
        const point = latest.points[metric]
        return (
          <View key={metric} style={[s.spread, { paddingVertical: 5 }]}>
            <Text style={{ color: navy }}>{researchMetricLabels[metric] ?? metric}</Text>
            <Text style={[s.title, s.numbers]}>{formatResearchValue(point)}</Text>
          </View>
        )
      })}
    </View>
  )
}

function IncomeRows({ research, mode }: { research: ResearchData; mode: ResearchMode }) {
  const rows = researchIncomeMetrics.map((metric) => ({
    metric,
    point: latestSeriesPoint(research, mode, metric),
  }))
  if (!rows.some((row) => row.point)) return null
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.title}>Income statement</Text>
      {rows.map(({ metric, point }) => (
        <View key={metric} style={[s.spread, { paddingVertical: 5 }]}>
          <View style={{ flexShrink: 1, paddingRight: 8 }}>
            <Text style={{ color: navy }}>{researchMetricLabels[metric] ?? metric}</Text>
            {point && <Text style={s.sub}>{periodLabel(point.period)}</Text>}
          </View>
          <Text style={[s.title, s.numbers]}>{formatResearchValue(point)}</Text>
        </View>
      ))}
    </View>
  )
}

export default function CompanyResearch({ asset }: { asset: Asset }) {
  const session = useSession()
  const [mode, setMode] = useState<ResearchMode>('annual')
  const assetId = asset.symbol.toLowerCase()
  const enabled = asset.kind === 'stock' && !!session?.ready && !!integrationOrigin
  const q = useQuery({
    queryKey: ['research', session?.id, session?.scope, assetId],
    enabled,
    gcTime: 300000,
    staleTime: 60000,
    retry: false,
    queryFn: async ({ signal }) =>
      parseResearch(
        await (
          await session!.client(signal, true)
        )(`assets/${encodeURIComponent(assetId)}/fundamentals`),
        assetId,
      ),
  })
  if (!session || asset.kind !== 'stock') return null
  const research = q.data
  const activeMode =
    research && research.availableModes.includes(mode) ? mode : (research?.availableModes[0] ?? 'annual')
  return (
    <View style={s.panel}>
      <View style={s.spread}>
        <Text style={s.title}>Company Research</Text>
        <Text style={s.sub}>SEC EDGAR</Text>
      </View>
      {!integrationOrigin ? (
        <Text style={s.sub}>Company Research requires the verified integration deployment.</Text>
      ) : !session.ready ? (
        <Text style={s.sub}>Company Research is available once your session is verified.</Text>
      ) : q.isPending ? (
        <View style={s.row}>
          <ActivityIndicator color={navy} />
          <Text style={s.sub}>Loading SEC company data…</Text>
        </View>
      ) : q.isError || !research ? (
        <>
          <Text style={s.sub}>Company Research unavailable. Check your connection or try again.</Text>
          <Retry label="Try again" press={() => void q.refetch()} busy={q.isFetching} />
        </>
      ) : (
        <Body
          research={research}
          mode={activeMode}
          select={setMode}
          retry={() => void q.refetch()}
          busy={q.isFetching}
        />
      )}
    </View>
  )
}
