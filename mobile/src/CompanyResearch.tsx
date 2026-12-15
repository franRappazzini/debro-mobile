import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useSession } from './session'
import { integrationOrigin } from './platform'
import {
  formatResearchValue,
  latestPeriodPoints,
  latestSeriesPoint,
  parseResearch,
  periodLabel,
  researchBalanceSheetMetrics,
  researchCashFlowMetrics,
  researchIncomeMetrics,
  researchMetricLabels,
  researchOverviewMetrics,
  researchStatusMessage,
  type Research as ResearchData,
  type ResearchMode,
} from './research'
import { bg, navy, s } from './components'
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

function MetricRow({ label, value, period }: { label: string; value: string; period?: string }) {
  return (
    <View style={[s.metricRow, { paddingVertical: 6 }]}>
      <View style={{ flexShrink: 1, paddingRight: 8 }}>
        <Text style={s.metricLabel}>{label}</Text>
        {period && <Text style={s.metricPeriod}>{period}</Text>}
      </View>
      <Text style={s.metricValue}>{value}</Text>
    </View>
  )
}

function KeyMetricsGrid({ research, mode }: { research: ResearchData; mode: ResearchMode }) {
  const latest = latestPeriodPoints(research, mode)
  if (!latest) return null
  return (
    <View style={s.grid}>
      {researchOverviewMetrics.map((metric) => {
        const point = latest.points[metric]
        return (
          <View key={metric} style={s.gridItem}>
            <Text style={s.gridLabel}>{researchMetricLabels[metric] ?? metric}</Text>
            <Text style={s.gridValue}>{formatResearchValue(point)}</Text>
            <Text style={s.gridPeriod}>{periodLabel(latest.period)}</Text>
          </View>
        )
      })}
    </View>
  )
}

function StatementRows({
  research,
  mode,
  metrics,
  title,
}: {
  research: ResearchData
  mode: ResearchMode
  metrics: readonly string[]
  title: string
}) {
  const rows = metrics.map((metric) => ({
    metric,
    point: latestSeriesPoint(research, mode, metric),
  }))
  if (!rows.some((row) => row.point)) return null
  return (
    <ExpandableSection title={title} initiallyExpanded={false}>
      {rows.map(({ metric, point }) => (
        <MetricRow
          key={metric}
          label={researchMetricLabels[metric] ?? metric}
          value={formatResearchValue(point)}
          period={point ? periodLabel(point.period) : undefined}
        />
      ))}
    </ExpandableSection>
  )
}

function FilingsSection({ research }: { research: ResearchData }) {
  if (research.filings.length === 0) return null
  return (
    <ExpandableSection title="SEC Filings" initiallyExpanded={false}>
      {research.filings.slice(0, 10).map((filing) => (
        <Pressable
          key={filing.accession}
          accessibilityRole="link"
          accessibilityLabel={`Open ${filing.form} filed ${filing.filingDate} on SEC.gov`}
          onPress={() => void Linking.openURL(filing.url).catch(() => undefined)}
          style={s.filingRow}
        >
          <View style={s.filingInfo}>
            <Text style={s.filingForm}>{filing.form}</Text>
            <Text style={s.filingDate}>{filing.filingDate}</Text>
          </View>
          <Text style={s.filingLink}>Open on SEC.gov ↗</Text>
        </Pressable>
      ))}
      {research.filingsStatus && !['available', 'stale'].includes(research.filingsStatus) && (
        <Text style={s.sub}>SEC filings are being prepared.</Text>
      )}
    </ExpandableSection>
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
      <View style={s.researchHeader}>
        <Text style={s.researchTitle}>{research.issuerName ?? 'Issuer unavailable'}</Text>
        {!!identity && <Text style={s.researchSubtitle}>{identity}</Text>}
      </View>
      {research.stale && <Text style={s.warning}>Stale snapshot · Refresh before relying on this data.</Text>}
      {!hasFundamentals ? (
        <>
          <Text style={s.sub}>{researchStatusMessage(research)}</Text>
          <Retry label="Refresh research" press={retry} busy={busy} />
        </>
      ) : (
        <>
          <View style={s.modeTabs}>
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
          <KeyMetricsGrid research={research} mode={mode} />
          <StatementRows research={research} mode={mode} metrics={researchIncomeMetrics} title="Income Statement" />
          <StatementRows research={research} mode={mode} metrics={researchBalanceSheetMetrics} title="Balance Sheet" />
          <StatementRows research={research} mode={mode} metrics={researchCashFlowMetrics} title="Cash Flow" />
          <FilingsSection research={research} />
          {(research.asOf || research.fetchedAt) && (
            <Text style={s.attribution}>
              {[
                research.asOf ? `Fiscal data as of ${research.asOf}` : null,
                research.fetchedAt ? 'SEC EDGAR snapshot' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
        </>
      )}
    </>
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