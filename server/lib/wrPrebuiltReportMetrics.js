/** Pure KPI / chart helpers for Work Request prebuilt reports. */

export const WR_PENDING_APPROVAL_STATUSES = Object.freeze([
  'pending_approval',
  'need_info',
  'info_provided',
])

const PENDING_SET = new Set(WR_PENDING_APPROVAL_STATUSES)

export function isPendingApprovalStatus(status) {
  return PENDING_SET.has(String(status || ''))
}

export function isConvertedRow(row) {
  return Boolean(row?.manual_work_order_id || row?.wo_number || row?.linked_wo_number)
}

export function submitTimestampMs(row) {
  if (row?.submitted_at) {
    const t = new Date(row.submitted_at).getTime()
    if (!Number.isNaN(t)) return t
  }
  if (row?.request_date) {
    const text = String(row.request_date).slice(0, 10)
    const t = new Date(`${text}T00:00:00.000Z`).getTime()
    if (!Number.isNaN(t)) return t
  }
  return null
}

export function approvalDurationHours(row) {
  if (!row?.approved_at) return null
  const approvedMs = new Date(row.approved_at).getTime()
  if (Number.isNaN(approvedMs)) return null
  const submitMs = submitTimestampMs(row)
  if (submitMs == null || approvedMs < submitMs) return null
  return (approvedMs - submitMs) / 3600000
}

function round1(value) {
  return Math.round(Number(value || 0) * 10) / 10
}

function pct(numerator, denominator) {
  if (!denominator) return 0
  return Math.round((numerator / denominator) * 1000) / 10
}

export function tallyWrSummaryMetrics(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  let pending = 0
  let approved = 0
  let rejected = 0
  let converted = 0

  for (const row of list) {
    const status = String(row.status || '')
    if (isPendingApprovalStatus(status)) pending += 1
    if (status === 'approved') approved += 1
    if (status === 'rejected') rejected += 1
    if (isConvertedRow(row)) converted += 1
  }

  return {
    total: list.length,
    pending_approval: pending,
    approved,
    rejected,
    converted,
  }
}

export function buildWrSummaryKpis(rows = []) {
  const m = tallyWrSummaryMetrics(rows)
  return [
    { key: 'total', label: 'Total Requests', value: m.total },
    { key: 'pending_approval', label: 'Pending Approval', value: m.pending_approval },
    { key: 'approved', label: 'Approved', value: m.approved },
    { key: 'rejected', label: 'Rejected', value: m.rejected },
    { key: 'converted', label: 'Converted to Work Orders', value: m.converted },
  ]
}

export function tallyWrApprovalMetrics(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  let approved = 0
  let rejected = 0
  let pending = 0
  let converted = 0
  let notConverted = 0
  let submittedDenom = 0
  let approvalHoursSum = 0
  let approvalHoursCount = 0

  for (const row of list) {
    const status = String(row.status || '')
    if (status !== 'cancelled') submittedDenom += 1
    if (status === 'approved') approved += 1
    if (status === 'rejected') rejected += 1
    if (isPendingApprovalStatus(status)) pending += 1
    if (isConvertedRow(row)) converted += 1
    else notConverted += 1

    const hours = approvalDurationHours(row)
    if (hours != null) {
      approvalHoursSum += hours
      approvalHoursCount += 1
    }
  }

  return {
    total: list.length,
    approved,
    rejected,
    pending_approval: pending,
    converted,
    not_converted: notConverted,
    submitted_denominator: submittedDenom,
    approval_rate: pct(approved, submittedDenom),
    rejection_rate: pct(rejected, submittedDenom),
    conversion_rate: pct(converted, approved),
    avg_approval_hours: approvalHoursCount ? round1(approvalHoursSum / approvalHoursCount) : 0,
    avg_approval_count: approvalHoursCount,
  }
}

export function buildWrApprovalKpis(rows = []) {
  const m = tallyWrApprovalMetrics(rows)
  return [
    { key: 'total', label: 'Total Requests', value: m.total },
    { key: 'approved', label: 'Approved Requests', value: m.approved },
    { key: 'rejected', label: 'Rejected Requests', value: m.rejected },
    { key: 'pending_approval', label: 'Pending Approval', value: m.pending_approval },
    { key: 'converted', label: 'Converted to Work Orders', value: m.converted },
    { key: 'not_converted', label: 'Not Converted', value: m.not_converted },
    { key: 'approval_rate', label: 'Approval Rate %', value: m.approval_rate },
    { key: 'rejection_rate', label: 'Rejection Rate %', value: m.rejection_rate },
    { key: 'conversion_rate', label: 'Conversion Rate %', value: m.conversion_rate },
    { key: 'avg_approval_hours', label: 'Avg Approval Time (hrs)', value: m.avg_approval_hours },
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

export function approvalTrendByDay(rows = []) {
  const counts = new Map()
  for (const row of rows) {
    if (!row?.approved_at) continue
    const day = String(row.approved_at).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    counts.set(day, (counts.get(day) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function approvalStatusBucket(row) {
  const status = String(row?.status || '')
  if (status === 'approved') return 'Approved'
  if (status === 'rejected') return 'Rejected'
  if (isPendingApprovalStatus(status)) return 'Pending Approval'
  if (status === 'cancelled') return 'Cancelled'
  if (status === 'submitted') return 'Submitted'
  return status || 'Other'
}
