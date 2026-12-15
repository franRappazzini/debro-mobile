export type ResearchMode = 'annual' | 'quarterly' | 'ttm'
export type ResearchPointStatus = 'reported' | 'derived' | 'missing' | 'conflicted' | 'noncomparable' | 'not_meaningful'
export type ResearchPeriod = {
  kind: string
  end: string
  fiscalLabel?: string | null
  quarter?: number | null
}
export type ResearchPoint = {
  id: string
  period: ResearchPeriod
  value: number | null
  status: ResearchPointStatus
  unit: string
}
export type ResearchFiling = {
  form: string
  filingDate: string
  reportDate: string | null
  accession: string
  url: string
}
export type Research = {
  assetId: string
  status: 'available' | 'stale' | 'pending' | 'unsupported' | 'unavailable' | 'ambiguous'
  reason: string | null
  stale: boolean
  issuerName: string | null
  cik: string | null
  ticker: string | null
  exchange: string | null
  asOf: string | null
  fetchedAt: string | null
  modes: Record<ResearchMode, Record<string, ResearchPoint[]>> | null
  availableModes: ResearchMode[]
  filings: ResearchFiling[]
  filingsStatus: string | null
}

const statuses = new Set(['available', 'stale', 'pending', 'unsupported', 'unavailable', 'ambiguous'])
const pointStatuses = new Set(['reported', 'derived', 'missing', 'conflicted', 'noncomparable', 'not_meaningful'])
const modes = ['annual', 'quarterly', 'ttm'] as const
const metricKey = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
const dateText = /^\d{4}-\d{2}-\d{2}$/
const formText = /^(?:10-K|10-Q|20-F|40-F|6-K|8-K|DEF 14A)(?:\/A)?$/

const short = (value: unknown, max: number) =>
  typeof value === 'string' && value.length > 0 && value.length <= max ? value : null

function validDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    dateText.test(value) &&
    !Number.isNaN(Date.parse(value + 'T00:00:00Z')) &&
    new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value
  )
}

function parsePeriod(value: unknown): ResearchPeriod | null {
  if (!value || typeof value !== 'object') return null
  const period = value as Record<string, unknown>
  if (typeof period.kind !== 'string' || period.kind.length > 24 || !validDate(period.end)) return null
  return {
    kind: period.kind,
    end: period.end,
    fiscalLabel: short(period.fiscalLabel, 48),
    quarter:
      typeof period.quarter === 'number' &&
      Number.isInteger(period.quarter) &&
      period.quarter >= 1 &&
      period.quarter <= 4
        ? period.quarter
        : null,
  }
}

function parseNodes(value: unknown): ResearchPoint[] | null {
  if (!Array.isArray(value) || value.length > 10000) return null
  const nodes: ResearchPoint[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return null
    const row = raw as Record<string, unknown>
    const id = short(row.id, 64)
    const period = parsePeriod(row.period)
    const unit = short(row.unit, 32)
    if (
      !id ||
      !metricKey.test(id) ||
      !period ||
      !unit ||
      typeof row.status !== 'string' ||
      !pointStatuses.has(row.status)
    )
      return null
    const pointStatus = row.status as ResearchPointStatus
    const pointValue =
      row.value === null ? null : typeof row.value === 'number' && Number.isFinite(row.value) ? row.value : null
    if (
      pointValue === null &&
      pointStatus !== 'missing' &&
      pointStatus !== 'conflicted' &&
      pointStatus !== 'noncomparable' &&
      pointStatus !== 'not_meaningful'
    )
      return null
    nodes.push({ id, period, value: pointValue, status: pointStatus, unit })
  }
  return nodes
}

function parseModes(value: unknown, nodes: ResearchPoint[]) {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const result = { annual: {}, quarterly: {}, ttm: {} } as Record<ResearchMode, Record<string, ResearchPoint[]>>
  let total = 0
  for (const mode of modes) {
    const metrics = raw[mode]
    if (!metrics || typeof metrics !== 'object') continue
    let metricCount = 0
    for (const [id, indexes] of Object.entries(metrics as Record<string, unknown>)) {
      if (!metricKey.test(id) || !Array.isArray(indexes) || ++metricCount > 256) return null
      total += indexes.length
      if (total > 50000) return null
      const points: ResearchPoint[] = []
      for (const index of indexes) {
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= nodes.length) return null
        const node = nodes[index]
        if (node.id !== id) return null
        points.push(node)
      }
      result[mode][id] = points
    }
  }
  return result
}

function parseFilings(value: unknown): { rows: ResearchFiling[]; status: string | null } {
  if (!value || typeof value !== 'object') return { rows: [], status: null }
  const section = value as Record<string, unknown>
  const status = short(section.status, 24)
  if (!Array.isArray(section.data)) return { rows: [], status }
  const rows: ResearchFiling[] = []
  for (const raw of section.data.slice(0, 150)) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const form = typeof row.form === 'string' && formText.test(row.form) ? row.form : null
    const filingDate = validDate(row.filingDate) ? row.filingDate : null
    const reportDate = row.reportDate === null ? null : validDate(row.reportDate) ? row.reportDate : undefined
    const accession =
      typeof row.accession === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(row.accession) ? row.accession : null
    if (!form || !filingDate || reportDate === undefined || !accession || typeof row.documentUrl !== 'string') continue
    try {
      const url = new URL(row.documentUrl)
      const parts = url.pathname.split('/')
      if (
        url.protocol !== 'https:' ||
        url.hostname !== 'www.sec.gov' ||
        url.search ||
        url.hash ||
        parts.length !== 7 ||
        parts[1] !== 'Archives' ||
        parts[2] !== 'edgar' ||
        parts[3] !== 'data' ||
        !/^\d+$/.test(parts[4]) ||
        parts[5] !== accession.replaceAll('-', '') ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(parts[6])
      )
        continue
      rows.push({ form, filingDate, reportDate, accession, url: url.href })
    } catch {
      continue
    }
  }
  return { rows, status }
}

export function isReported(point: ResearchPoint | null | undefined): point is ResearchPoint & { value: number } {
  return !!point && point.value !== null && (point.status === 'reported' || point.status === 'derived')
}

export function parseResearch(raw: unknown, assetId: string): Research {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid research')
  const data = raw as Record<string, unknown>
  if (
    data.assetId !== assetId ||
    data.source !== 'SEC EDGAR' ||
    typeof data.status !== 'string' ||
    !statuses.has(data.status)
  )
    throw Error('Invalid research')
  const issuer =
    data.issuer && typeof data.issuer === 'object'
      ? ((data.issuer as Record<string, unknown>).registrant as unknown)
      : null
  const registrant = issuer && typeof issuer === 'object' ? (issuer as Record<string, unknown>) : null
  const security =
    data.security && typeof data.security === 'object' ? (data.security as Record<string, unknown>) : null
  const cik =
    registrant && typeof registrant.cik === 'string' && /^\d{10}$/.test(registrant.cik) ? registrant.cik : null
  const fundamentals =
    data.fundamentals && typeof data.fundamentals === 'object' ? (data.fundamentals as Record<string, unknown>) : null
  const compact =
    fundamentals?.data && typeof fundamentals.data === 'object' ? (fundamentals.data as Record<string, unknown>) : null
  let nodes: ResearchPoint[] | null = null
  let parsedModes: Research['modes'] = null
  if (compact) {
    nodes = parseNodes(compact.nodes)
    if (!nodes) throw Error('Invalid research')
    parsedModes = parseModes(compact, nodes)
    if (!parsedModes) throw Error('Invalid research')
  }
  const availableModes = parsedModes
    ? modes.filter((mode) =>
        Object.values(parsedModes![mode]).some((points) => points.some((point) => isReported(point))),
      )
    : []
  const filings = parseFilings(data.filings)
  const status = data.status as Research['status']
  return {
    assetId,
    status,
    reason: short(data.reason, 64),
    stale: status === 'stale' || fundamentals?.status === 'stale' || filings.status === 'stale',
    issuerName: short(registrant?.name, 200),
    cik,
    ticker: short(security?.ticker, 48),
    exchange: short(security?.exchange, 32),
    asOf: short(compact?.asOf, 32),
    fetchedAt: short(compact?.fetchedAt, 64),
    modes: parsedModes,
    availableModes,
    filings: filings.rows,
    filingsStatus: filings.status,
  }
}

export const researchMetricLabels: Record<string, string> = {
  revenue: 'Revenue',
  grossProfit: 'Gross profit',
  operatingIncome: 'Operating income',
  netIncome: 'Net income',
  consolidatedNetIncome: 'Consolidated net income',
  dilutedEps: 'Diluted EPS',
  dilutedShares: 'Diluted shares',
  assets: 'Assets',
  liabilities: 'Liabilities',
  equity: 'Equity',
  currentAssets: 'Current assets',
  currentLiabilities: 'Current liabilities',
  cash: 'Cash',
  sharesOutstanding: 'Shares outstanding',
  operatingCashFlow: 'Operating cash flow',
  capexPpe: 'Capital expenditures',
  fcfPpe: 'Free cash flow',
  grossMargin: 'Gross margin',
  operatingMargin: 'Operating margin',
  netMargin: 'Net margin',
  fcfMargin: 'FCF margin',
  currentRatio: 'Current ratio',
  revenueGrowth: 'Revenue growth',
  netIncomeGrowth: 'Net income growth',
  roa: 'Return on assets',
  roe: 'Return on equity',
}

export const researchOverviewMetrics = ['revenue', 'netIncome', 'netMargin', 'dilutedEps'] as const
export const researchIncomeMetrics = ['revenue', 'grossProfit', 'operatingIncome', 'netIncome', 'dilutedEps'] as const
export const researchBalanceSheetMetrics = ['assets', 'liabilities', 'equity', 'currentAssets', 'currentLiabilities', 'cash', 'sharesOutstanding'] as const
export const researchCashFlowMetrics = ['operatingCashFlow', 'capexPpe', 'fcfPpe', 'fcfMargin'] as const

export function formatResearchDate(end: string) {
  const date = new Date(end + 'T00:00:00Z')
  return Number.isNaN(date.getTime())
    ? end
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
        date,
      )
}

export function periodLabel(period: ResearchPeriod) {
  if (period.fiscalLabel) return period.fiscalLabel
  if (period.kind === 'quarter' && period.quarter) return `Q${period.quarter} ${formatResearchDate(period.end)}`
  if (period.kind === 'ttm') return `TTM ${formatResearchDate(period.end)}`
  return formatResearchDate(period.end)
}

export function latestPeriodPoints(research: Research, mode: ResearchMode) {
  const series = research.modes?.[mode]
  if (!series) return null
  const periods = new Map<string, ResearchPeriod>()
  for (const points of Object.values(series))
    for (const point of points) if (isReported(point)) periods.set(point.period.end, point.period)
  const latest = [...periods.values()].sort((a, b) => a.end.localeCompare(b.end)).at(-1)
  if (!latest) return null
  return {
    period: latest,
    points: Object.fromEntries(
      Object.entries(series).map(([metric, points]) => [
        metric,
        points.find((point) => point.period.end === latest.end) ?? null,
      ]),
    ) as Record<string, ResearchPoint | null>,
  }
}

export function latestSeriesPoint(research: Research, mode: ResearchMode, metric: string) {
  const points = research.modes?.[mode]?.[metric] ?? []
  return (
    [...points]
      .filter(isReported)
      .sort((a, b) => a.period.end.localeCompare(b.period.end))
      .at(-1) ?? null
  )
}

export function formatResearchValue(point: ResearchPoint | null | undefined) {
  if (!isReported(point)) return 'Not reported'
  const value = point.value
  const unit = point.unit
  if (unit === 'percent') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value) + '%'
  if (unit === 'ratio') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
  if (unit === 'USD/shares')
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  if (unit === 'shares')
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value)
}

export function researchStatusMessage(research: Research) {
  if (research.status === 'pending') return 'Financial data is being prepared for this company.'
  if (research.status === 'unsupported')
    return research.reason === 'fund_profile'
      ? 'Company Research is not available for funds.'
      : 'This issuer is not covered by the supported SEC financial statements.'
  if (research.status === 'ambiguous') return 'SEC filings for this company could not be verified unequivocally.'
  if (research.status === 'unavailable') return 'Verified SEC company data is currently unavailable.'
  if (research.status === 'stale') return 'Showing a stale SEC snapshot. Refresh before relying on it.'
  return ''
}
