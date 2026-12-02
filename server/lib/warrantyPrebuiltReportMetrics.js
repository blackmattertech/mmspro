/**
 * Pure KPI / chart helpers for Warranty prebuilt reports.
 * Aligns with warrantyService.warrantyStatusKey (30-day soon window),
 * and adds Not Yet Active + Incomplete for reporting.
 */

import { warrantyStatusKey } from './warrantyService.js'

export const WARRANTY_SOON_WINDOW_DAYS = 30

export const WARRANTY_COVERAGE_LABELS = Object.freeze({
  active: 'Active',
  expiring_soon: 'Expiring Soon',
  expired: 'Expired',
  not_yet_active: 'Not Yet Active',
  incomplete: 'Incomplete',
})

function dateOnly(value) {
  if (!value) return null
  const day = String(value).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
}

function startOfLocalDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function remainingDaysUntil(endDate, now = new Date()) {
  const end = dateOnly(endDate)
  if (!end) return null
  const today = startOfLocalDay(now)
  const endMs = new Date(`${end}T00:00:00`).getTime()
  if (Number.isNaN(endMs)) return null
  const diff = Math.floor((endMs - today.getTime()) / 86400000)
  return diff
}

/**
 * Coverage classification for the Warranty Expiry report.
 * - incomplete: missing/invalid end date
 * - not_yet_active: start date in the future
 * - otherwise mirrors warrantyStatusKey (in_warranty / expiring_soon / out_of_warranty)
 */
export function classifyWarrantyCoverage(row, now = new Date()) {
  const end = dateOnly(row?.warranty_end)
  if (!end) return 'incomplete'

  const start = dateOnly(row?.warranty_start)
  const today = startOfLocalDay(now)
  const todayIso = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')

  if (start && start > todayIso) return 'not_yet_active'

  const key = warrantyStatusKey({ warranty_end: end }, now)
  if (key === 'in_warranty') return 'active'
  if (key === 'expiring_soon') return 'expiring_soon'
  return 'expired'
}

export function coverageLabel(key) {
  return WARRANTY_COVERAGE_LABELS[key] || key || '—'
}

export function expiryPeriodBucket(remainingDays) {
  if (remainingDays == null) return 'incomplete'
  if (remainingDays < 0) return 'expired'
  if (remainingDays <= 7) return 'within_7'
  if (remainingDays <= 30) return 'within_30'
  if (remainingDays <= 60) return 'within_60'
  if (remainingDays <= 90) return 'within_90'
  return 'beyond_90'
}

export const EXPIRY_PERIOD_LABELS = Object.freeze({
  expired: 'Expired',
  within_7: 'Expiring within 7 days',
  within_30: 'Expiring within 30 days',
  within_60: 'Expiring within 60 days',
  within_90: 'Expiring within 90 days',
  beyond_90: 'More than 90 days',
  incomplete: 'Incomplete',
})

export function matchesExpiryPeriodFilter(remainingDays, filterValue) {
  if (!filterValue) return true
  return expiryPeriodBucket(remainingDays) === filterValue
}

export function buildWarrantyExpiryKpis(rows = []) {
  let active = 0
  let expiringSoon = 0
  let expired = 0
  let notYetActive = 0

  for (const row of rows) {
    const key = row.coverage_key || classifyWarrantyCoverage(row)
    if (key === 'active') active += 1
    else if (key === 'expiring_soon') expiringSoon += 1
    else if (key === 'expired') expired += 1
    else if (key === 'not_yet_active') notYetActive += 1
  }

  return [
    { key: 'total', label: 'Total Warranties', value: rows.length },
    { key: 'active', label: 'Active Warranties', value: active },
    { key: 'expiring_soon', label: 'Expiring Soon', value: expiringSoon },
    { key: 'expired', label: 'Expired Warranties', value: expired },
    { key: 'not_yet_active', label: 'Not Yet Active', value: notYetActive },
  ]
}

export function chartCountsByKey(rows = [], keyFn, { limit = 12 } = {}) {
  const counts = new Map()
  for (const row of rows) {
    const key = String(keyFn(row) || '—').trim() || '—'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

export function upcomingExpiryByMonth(rows = [], { limit = 12 } = {}) {
  const counts = new Map()
  for (const row of rows) {
    const key = row.coverage_key || classifyWarrantyCoverage(row)
    if (key === 'expired' || key === 'incomplete') continue
    const end = dateOnly(row.warranty_end)
    if (!end) continue
    const month = end.slice(0, 7)
    counts.set(month, (counts.get(month) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, limit)
}

export function formatRemainingDays(remainingDays) {
  if (remainingDays == null) return '—'
  if (remainingDays < 0) return '0'
  return String(remainingDays)
}
