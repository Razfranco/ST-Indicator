import test from 'node:test'
import assert from 'node:assert/strict'
import { formatILS, formatDate } from '../src/lib/format.ts'

test('formatILS never shows negative zero', () => {
  assert.equal(formatILS(-0), '0 ₪')
  assert.equal(formatILS(-0.2), '0 ₪')
  assert.equal(formatILS(-0.004, 2), '0 ₪')
  assert.equal(formatILS(-5), '-5 ₪')
  assert.equal(formatILS(1200), '+1,200 ₪')
})

test('formatDate shows dd.mm.yyyy for date-only and timestamp values', () => {
  assert.equal(formatDate('2026-12-10'), '10.12.2026')
  assert.equal(formatDate('2026-12-10T22:30:00Z'), '11.12.2026')
  assert.equal(formatDate(null), '—')
})

import { formatDateTime, percentChange, formatDelta } from '../src/lib/format.ts'

test('formatDateTime shows dd.mm.yyyy, HH:MM in Israel time', () => {
  assert.equal(formatDateTime('2026-12-13T15:30:00Z'), '13.12.2026, 17:30')
  assert.equal(formatDateTime(null), '—')
})

test('percentChange handles zero and missing baselines', () => {
  assert.equal(percentChange(120, 100), 20)
  assert.equal(percentChange(50, 100), -50)
  assert.equal(percentChange(10, 0), null)
  assert.equal(percentChange(10, null), null)
})

test('formatDelta shows arrow, sign-free magnitude and one decimal max', () => {
  assert.equal(formatDelta(12.345), '▲ 12.3%')
  assert.equal(formatDelta(-3), '▼ 3%')
  assert.equal(formatDelta(0), '0%')
  assert.equal(formatDelta(null), '—')
})

test('formatCompact: קיצור לצירים', async () => {
  const { formatCompact } = await import('../src/lib/format.ts')
  assert.equal(formatCompact(0, '$'), '$0')
  assert.equal(formatCompact(950, '$'), '$950')
  assert.equal(formatCompact(1250, '$'), '$1.3K')
  assert.equal(formatCompact(-1200, '₪'), '-1.2K ₪')
  assert.equal(formatCompact(2_000_000), '2M')
  assert.equal(formatCompact(-0.2, '₪'), '0 ₪')
  assert.equal(formatCompact(999.6), '1K')
  assert.equal(formatCompact(999_960), '1M')
})

test('formatCurrency: סימן לפני הדולר', async () => {
  const { formatCurrency } = await import('../src/lib/format.ts')
  assert.equal(formatCurrency(-217), '-$217')
  assert.equal(formatCurrency(4768), '+$4,768')
  assert.equal(formatCurrency(-0.3), '$0')
  assert.equal(formatCurrency(-216.5), '-$217')
  assert.equal(formatCurrency(216.5), '+$217')
  assert.equal(formatCurrency(null), '—')
})
