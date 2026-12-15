import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatResearchDate,
  formatResearchValue,
  isReported,
  latestPeriodPoints,
  latestSeriesPoint,
  parseResearch,
  periodLabel,
  researchStatusMessage,
} from '../src/research.ts'

const period = (end, extra = {}) => ({ kind: 'annual', end, ...extra })
const node = (id, end, value, status = 'reported', unit = 'USD', extra = {}) => ({
  id,
  period: period(end, extra),
  value,
  status,
  unit,
})
const response = () => ({
  assetId: 'aaplx',
  status: 'available',
  reason: null,
  source: 'SEC EDGAR',
  issuer: { registrant: { cik: '0000320193', name: 'Apple Inc.' } },
  security: { ticker: 'AAPL', exchange: 'Nasdaq' },
  fundamentals: {
    status: 'available',
    data: {
      asOf: '2025-09-27',
      fetchedAt: '2025-10-01T00:00:00.000Z',
      nodes: [
        node('revenue', '2024-09-28', 391_035_000_000),
        node('revenue', '2023-09-30', 383_285_000_000),
        node('netIncome', '2024-09-28', 93_736_000_000),
        node('dilutedEps', '2024-09-28', null, 'missing', 'USD/shares'),
        node('revenue', '2024-06-29', 85_777_000_000, 'reported', 'USD', {
          kind: 'quarter',
          quarter: 3,
        }),
        node('average-assets', '2024-09-28', null, 'not_meaningful', 'USD'),
      ],
      annual: { revenue: [0, 1], netIncome: [2], dilutedEps: [3], 'average-assets': [5] },
      quarterly: { revenue: [4] },
      ttm: {},
    },
  },
  filings: {
    status: 'available',
    data: [
      {
        form: '10-K',
        filingDate: '2024-11-01',
        reportDate: '2024-09-28',
        accession: '0000320193-24-000123',
        documentUrl: 'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm',
      },
    ],
  },
})

test('research parser preserves verified SEC metrics, modes and archives', () => {
  const research = parseResearch(response(), 'aaplx')
  assert.equal(research.status, 'available')
  assert.equal(research.issuerName, 'Apple Inc.')
  assert.equal(research.cik, '0000320193')
  assert.equal(research.asOf, '2025-09-27')
  assert.deepEqual(research.availableModes, ['annual', 'quarterly'])
  assert.equal(research.modes?.annual['average-assets']?.[0]?.status, 'not_meaningful')
  assert.equal(formatResearchValue(research.modes?.annual['average-assets']?.[0]), 'Not reported')
  assert.equal(research.filings.length, 1)
  assert.equal(
    research.filings[0].url,
    'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm',
  )
  const latest = latestPeriodPoints(research, 'annual')
  assert.equal(latest?.period.end, '2024-09-28')
  assert.equal(latest?.points.revenue?.value, 391_035_000_000)
  assert.equal(latest?.points.dilutedEps?.value, null)
  assert.equal(latestSeriesPoint(research, 'quarterly', 'revenue')?.value, 85_777_000_000)
  assert.equal(isReported(latest?.points.dilutedEps), false)
  assert.equal(formatResearchValue(latest?.points.revenue), '$391.04B')
  assert.equal(formatResearchValue(latest?.points.dilutedEps), 'Not reported')
  assert.equal(periodLabel(period('2024-09-28', { kind: 'quarter', quarter: 3 })), 'Q3 Sep 28, 2024')
  assert.equal(formatResearchDate('2024-09-28'), 'Sep 28, 2024')
})

test('research parser rejects cross-asset, malformed and unsafe responses', () => {
  assert.throws(() => parseResearch(response(), 'nvda'))
  const wrongSource = response()
  wrongSource.source = 'Other'
  assert.throws(() => parseResearch(wrongSource, 'aaplx'))
  const wrongNode = response()
  wrongNode.fundamentals.data.nodes[0].status = 'estimated'
  assert.throws(() => parseResearch(wrongNode, 'aaplx'))
  const badValue = response()
  badValue.fundamentals.data.nodes[0].value = null
  assert.throws(() => parseResearch(badValue, 'aaplx'))
  const outOfRange = response()
  outOfRange.fundamentals.data.annual.revenue = [99]
  assert.throws(() => parseResearch(outOfRange, 'aaplx'))
  const mismatched = response()
  mismatched.fundamentals.data.annual.revenue = [2]
  assert.throws(() => parseResearch(mismatched, 'aaplx'))
  const badPeriod = response()
  badPeriod.fundamentals.data.nodes[0].period.end = '2024-02-30'
  assert.throws(() => parseResearch(badPeriod, 'aaplx'))
  for (const documentUrl of [
    'http://www.sec.gov/Archives/edgar/data/320193/000032019324000123/a.htm',
    'https://www.sec.gov.evil.test/Archives/edgar/data/320193/000032019324000123/a.htm',
    'https://www.sec.gov/Archives/edgar/data/320193/000000000000000000/a.htm',
    'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/../a.htm',
    'https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/a.htm?x=1',
  ]) {
    const unsafe = response()
    unsafe.filings.data[0].documentUrl = documentUrl
    assert.equal(parseResearch(unsafe, 'aaplx').filings.length, 0, documentUrl)
  }
})

test('unsupported research retains honest status without fabricated statements', () => {
  const unsupported = {
    assetId: 'spyx',
    status: 'unsupported',
    reason: 'fund_profile',
    source: 'SEC EDGAR',
    issuer: { reason: 'fund_profile' },
    security: { ticker: 'SPY' },
    fundamentals: { status: 'unavailable', data: null },
    filings: { status: 'unavailable', data: [] },
  }
  const research = parseResearch(unsupported, 'spyx')
  assert.equal(research.availableModes.length, 0)
  assert.equal(research.modes, null)
  assert.match(researchStatusMessage(research), /not available for funds/i)
  assert.equal(
    researchStatusMessage({ ...research, status: 'pending', reason: null }),
    'Financial data is being prepared for this company.',
  )
  assert.match(researchStatusMessage({ ...research, status: 'stale' }), /stale SEC snapshot/i)
})
