/** Pure KPI / chart helpers for Work Order prebuilt reports. */

export const AGING_BUCKETS = Object.freeze([
  { id: '0-3', label: '0–3 Days', min: 0, max: 3 },
  { id: '4-7', label: '4–7 Days', min: 4, max: 7 },
  { id: '8-15', label: '8–15 Days', min: 8, max: 15 },
  { id: '16-30', label: '16–30 Days', min: 16, max: 30 },
  { id: '30-plus', label: 'Above 30 Days', min: 31, max: Infinity },
])

export function phaseForStatus(status, phaseMap = {}) {
  const key = String(status || '')
  if (phaseMap[key]) return phaseMap[key]
  // Safe defaults aligned with shared/statusPhaseMaps work_order defaults.
  if (['assigned', 'accepted', 'draft'].includes(key)) return 'open'
  if (['started', 'in_progress'].includes(key)) return 'in_progress'
  if (['waiting_material', 'waiting_shutdown', 'on_hold', 'returned_rework'].includes(key)) return 'waiting'
  if (['completed', 'verified'].includes(key)) return 'done'
  if (['closed', 'cancelled'].includes(key)) return 'closed'
  return 'open'
}

export function isTerminalPhase(phase) {
  return phase === 'done' || phase === 'closed'
}

export function isBacklogPhase(phase) {
  return phase === 'open' || phase === 'in_progress' || phase === 'waiting'
}

export function agingDaysFrom(iso, now = new Date()) {
  if (!iso) return null
  const start = new Date(iso)
  if (Number.isNaN(start.getTime())) return null
  const ms = now.getTime() - start.getTime()
  if (ms < 0) return 0
  return Math.floor(ms / 86400000)
}

export function agingBucketForDays(days) {
  if (days == null || Number.isNaN(Number(days))) return null
  const value = Number(days)
  for (const bucket of AGING_BUCKETS) {
    if (value >= bucket.min && value <= bucket.max) return bucket
  }
  return AGING_BUCKETS[AGING_BUCKETS.length - 1]
}

export function completionTimestamp(row) {
  return row?.closed_at || row?.verified_at || row?.work_end_at || null
}

export function dueTimestamp(row) {
  return row?.planned_end_at || row?.scheduled_at || row?.planned_start_at || row?.due_at || null
}

export function classifyCompletion(row) {
  const completedAt = completionTimestamp(row)
  if (!completedAt) return null
  const dueAt = dueTimestamp(row)
  if (!dueAt) return 'no_due_date'
  const completedMs = new Date(completedAt).getTime()
  const dueMs = new Date(dueAt).getTime()
  if (Number.isNaN(completedMs) || Number.isNaN(dueMs)) return 'no_due_date'
  return completedMs <= dueMs ? 'on_time' : 'late'
}

function pct(numerator, denominator) {
  if (!denominator) return 0
  return Math.round((numerator / denominator) * 1000) / 10
}

function round1(value) {
  return Math.round(Number(value || 0) * 10) / 10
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

export function trendByDay(rows = [], dateFn) {
  const counts = new Map()
  for (const row of rows) {
    const raw = dateFn(row)
    if (!raw) continue
    const day = String(raw).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    counts.set(day, (counts.get(day) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function buildWoSummaryKpis(rows = [], phaseMap = {}, now = new Date()) {
  let open = 0
  let inProgress = 0
  let completed = 0
  let overdue = 0

  for (const row of rows) {
    const phase = phaseForStatus(row.status, phaseMap)
    if (phase === 'open') open += 1
    else if (phase === 'in_progress' || phase === 'waiting') inProgress += 1
    else if (phase === 'done' || phase === 'closed') completed += 1

    if (!isTerminalPhase(phase)) {
      const dueAt = dueTimestamp(row)
      if (dueAt && new Date(dueAt) < now) overdue += 1
    }
  }

  return [
    { key: 'total', label: 'Total Work Orders', value: rows.length },
    { key: 'open', label: 'Open Work Orders', value: open },
    { key: 'in_progress', label: 'In Progress', value: inProgress },
    { key: 'completed', label: 'Completed', value: completed },
    { key: 'overdue', label: 'Overdue', value: overdue },
  ]
}

export function buildWoBacklogKpis(rows = [], now = new Date()) {
  const list = Array.isArray(rows) ? rows : []
  let overdue = 0
  let critical = 0
  let agingSum = 0
  let oldest = 0

  for (const row of list) {
    const days = row.days_outstanding != null
      ? Number(row.days_outstanding)
      : agingDaysFrom(row.created_at, now)
    if (days != null) {
      agingSum += days
      if (days > oldest) oldest = days
    }
    const dueAt = dueTimestamp(row)
    if (dueAt && new Date(dueAt) < now) overdue += 1
    const priority = String(row.priority || '').toLowerCase()
    if (['high', 'urgent', 'critical'].includes(priority)) critical += 1
  }

  return [
    { key: 'total_open', label: 'Total Open Work Orders', value: list.length },
    { key: 'overdue', label: 'Overdue Work Orders', value: overdue },
    { key: 'critical_pending', label: 'Critical Pending Work Orders', value: critical },
    { key: 'avg_aging', label: 'Average Aging', value: list.length ? Math.round(agingSum / list.length) : 0 },
    { key: 'oldest', label: 'Oldest Pending (days)', value: oldest },
  ]
}

export function buildWoCompletionKpis(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  let completed = 0
  let onTime = 0
  let late = 0
  let withDue = 0

  for (const row of list) {
    const classification = row.completion_classification || classifyCompletion(row)
    const done = Boolean(completionTimestamp(row) || classification)
    if (done) completed += 1
    if (classification === 'on_time') {
      onTime += 1
      withDue += 1
    } else if (classification === 'late') {
      late += 1
      withDue += 1
    }
  }

  return [
    { key: 'total_due', label: 'Total Work Orders Due', value: list.length },
    { key: 'completed', label: 'Completed Work Orders', value: completed },
    { key: 'on_time', label: 'Completed On Time', value: onTime },
    { key: 'late', label: 'Completed Late', value: late },
    { key: 'completion_rate', label: 'Completion Rate %', value: pct(completed, list.length) },
    { key: 'on_time_rate', label: 'On-time Rate %', value: pct(onTime, withDue) },
  ]
}

export function buildWoBreakdownKpis(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  const assets = new Set()
  const deptHours = new Map()
  let downtime = 0
  let open = 0
  let hoursKnown = 0

  for (const row of list) {
    if (row.equipment_id || row.equipment || row.asset_code) {
      assets.add(row.equipment_id || row.equipment || row.asset_code)
    }
    const hours = row.breakdown_hours
    if (hours != null && hours !== '' && !Number.isNaN(Number(hours))) {
      const value = Number(hours)
      downtime += value
      hoursKnown += 1
      const dept = row.department || '—'
      deptHours.set(dept, (deptHours.get(dept) || 0) + value)
    }
    const ongoing = Boolean(row._ongoing || (row.breakdown_start_at && !row.breakdown_end_at))
    const openPhase = row.status
      ? isBacklogPhase(phaseForStatus(row.status, row._phase_map || {}))
      : false
    if (ongoing || openPhase) open += 1
  }

  let topDept = '—'
  let topHours = -1
  for (const [dept, hours] of deptHours.entries()) {
    if (hours > topHours) {
      topHours = hours
      topDept = dept
    }
  }

  return [
    { key: 'incidents', label: 'Total Breakdown Incidents', value: list.length },
    {
      key: 'downtime_hours',
      label: 'Total Breakdown Downtime (Hours)',
      value: hoursKnown ? round1(downtime) : null,
      display: hoursKnown ? String(round1(downtime)) : '—',
    },
    { key: 'affected_assets', label: 'Affected Assets', value: assets.size },
    { key: 'open_breakdowns', label: 'Open Breakdown Work Orders', value: open },
    { key: 'top_department', label: 'Highest Downtime Department', value: topDept },
  ]
}
