import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalize, stale } from '../src/marketData.ts'
import list from '../src/catalog.json' with { type: 'json' }
const now = 1780000000000
const row = { ...list[0], price: 123, updatedAt: now, change: 0, low24h: 120, high24h: 130 }

test('catalog cannot override local identity or borrow other symbols', () => {
  assert.throws(() => normalize([{ ...row, mint: list[1].mint }], list, now))
  assert.throws(() => normalize([row, row], list, now))
  const result = normalize([{ ...row, name: 'changed' }], list, now)
  assert.equal(result[0].name, list[0].name)
  assert.equal(result[1].price, null)
  assert.equal(result[0].change, 0)
  assert.equal(stale(result[0], now + 600001), true)
})
test('invalid updates, inconsistent ranges and untrusted images stay unavailable', () => {
  const [a] = normalize(
    [{ ...row, low24h: 140, image: 'https://assets.coingecko.com.evil.org/logo', liquidityUsd: 30 }],
    list,
    now,
  )
  for (const field of ['image', 'low24h', 'high24h', 'liquidityUsd']) assert.equal(a[field], null)
  assert.equal(normalize([{ ...row, updatedAt: now + 90000 }], list, now)[0].price, null)
})
test('verified snapshot contains distinct Solana mints and every live mapping', async () => {
  const { equities } = await import('../../backend/lib/catalog.mjs')
  assert.equal(list.length, 108)
  assert.equal(new Set(list.map((a) => a.symbol)).size, list.length)
  assert.equal(new Set(list.map((a) => a.mint)).size, list.length)
  for (const a of equities) assert.equal(list.find((l) => l.symbol === a.symbol)?.mint, a.mint)
})
