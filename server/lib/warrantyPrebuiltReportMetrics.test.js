import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildWarrantyExpiryKpis,
  classifyWarrantyCoverage,
  expiryPeriodBucket,
  formatRemainingDays,
  matchesExpiryPeriodFilter,
  remainingDaysUntil,
} from './warrantyPrebuiltReportMetrics.js'

const now = new Date(2026, 11, 2) // local 2 Dec 2026

test('coverage classification mirrors app soon window and adds not-yet-active', () => {
  assert.equal(classifyWarrantyCoverage({ warranty_end: null }, now), 'incomplete')
  assert.equal(classifyWarrantyCoverage({
    warranty_start: '2027-01-01',
    warranty_end: '2027-12-01',
  }, now), 'not_yet_active')
  assert.equal(classifyWarrantyCoverage({ warranty_end: '2026-11-01' }, now), 'expired')
  assert.equal(classifyWarrantyCoverage({ warranty_end: '2026-12-20' }, now), 'expiring_soon')
  assert.equal(classifyWarrantyCoverage({ warranty_end: '2027-06-01' }, now), 'active')
})

test('remaining days never shows negatives as active coverage', () => {
  assert.equal(remainingDaysUntil('2026-11-01', now) < 0, true)
  assert.equal(formatRemainingDays(remainingDaysUntil('2026-11-01', now)), '0')
  assert.equal(formatRemainingDays(remainingDaysUntil('2026-12-12', now)), '10')
  assert.equal(formatRemainingDays(null), '—')
})

test('expiry period buckets and filter matching', () => {
  assert.equal(expiryPeriodBucket(-1), 'expired')
  assert.equal(expiryPeriodBucket(5), 'within_7')
  assert.equal(expiryPeriodBucket(20), 'within_30')
  assert.equal(expiryPeriodBucket(45), 'within_60')
  assert.equal(expiryPeriodBucket(80), 'within_90')
  assert.equal(expiryPeriodBucket(120), 'beyond_90')
  assert.equal(matchesExpiryPeriodFilter(20, 'within_30'), true)
  assert.equal(matchesExpiryPeriodFilter(20, 'expired'), false)
})

test('KPIs count unique warranties without inventing incomplete as active', () => {
  const kpis = buildWarrantyExpiryKpis([
    { coverage_key: 'active' },
    { coverage_key: 'expiring_soon' },
    { coverage_key: 'expired' },
    { coverage_key: 'not_yet_active' },
    { coverage_key: 'incomplete' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 5)
  assert.equal(byKey.active, 1)
  assert.equal(byKey.expiring_soon, 1)
  assert.equal(byKey.expired, 1)
  assert.equal(byKey.not_yet_active, 1)
})
