/** Pure KPI / chart helpers for Preventive Maintenance prebuilt reports. */

import { isOverdue } from './pmSchedule.js'

const SCHEDULE_META_PREFIX = 'pm_schedule_v1:'

export function unpackPmScheduleMeta(row = {}) {
  const raw = row.working_shift
  if (typeof raw === 'string' && raw.startsWith(SCHEDULE_META_PREFIX)) {
    try {
      const parsed = JSON.parse(raw.slice(SCHEDULE_META_PREFIX.length))
      return {
        calendar_unit: parsed.calendar_unit || null,
        last_reading: parsed.last_reading ?? null,
        reading_interval: parsed.reading_interval ?? null,
        whichever_comes_first: parsed.whichever_comes_first !== false,
        custom_interval: parsed.custom_interval ?? null,
        custom_unit: parsed.custom_unit || null,
        never_ends: parsed.never_ends === true,
        is_recurring: parsed.is_recurring !== false,
      }
    } catch {
      // fall through
    }
  }
  return {
    calendar_unit: row.calendar_unit || null,
    last_reading: row.last_reading ?? null,
    reading_interval: row.reading_interval ?? null,
    whichever_comes_first: row.whichever_comes_first !== false,
    custom_interval: row.custom_interval ?? null,
    custom_unit: row.custom_unit || null,
    never_ends: row.never_ends === true,
    is_recurring: row.is_recurring !== false,
  }
}

export function scheduleTypeLabel(scheduleType) {
  const key = String(scheduleType || '').toLowerCase()
  if (key === 'calendar') return 'Calendar'
  if (key === 'reading' || key === 'meter' || key === 'runtime') return 'Meter'
  if (key === 'both') return 'Whichever comes first'
  return scheduleType || '—'
}

export function formatPmFrequency(plan, meta = {}) {
  const type = String(plan?.schedule_type || '').toLowerCase()
  const every = Math.max(1, Number(plan?.every_n) || 1)
  const unit = meta.calendar_unit || 'month'
  const readingInterval = meta.reading_interval
  if (type === 'reading' || type === 'meter' || type === 'runtime') {
    return readingInterval != null ? `Every ${readingInterval} units` : 'Meter-based'
  }
  if (type === 'both') {
    const calendar = `Every ${every} ${unit}${every > 1 ? 's' : ''}`
    const meter = readingInterval != null ? ` / every ${readingInterval} units` : ''
    return `${calendar}${meter}`
  }
  return `Every ${every} ${unit}${every > 1 ? 's' : ''}`
}

export function nextDueMeterReading(meta = {}) {
  if (meta.last_reading == null || meta.reading_interval == null) return null
  const last = Number(meta.last_reading)
  const interval = Number(meta.reading_interval)
  if (!Number.isFinite(last) || !Number.isFinite(interval)) return null
  return last + interval
}

/** Classify a live PM plan relative to today and the reporting window. */
export function classifyPmScheduleBucket(plan, now = new Date()) {
  if (String(plan?.status || '') === 'inactive') return 'inactive'
  const due = plan?.next_due_at ? String(plan.next_due_at).slice(0, 10) : null
  if (!due) return 'no_due'
  if (isOverdue(plan, now) || String(plan.status || '') === 'overdue') return 'overdue'
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dueDate = new Date(`${due}T00:00:00`)
  if (Number.isNaN(dueDate.getTime())) return 'no_due'
  if (dueDate.getTime() <= today.getTime()) return 'due'
  return 'upcoming'
}

export function dayInRange(iso, dateFrom, dateTo) {
  if (!iso || !dateFrom || !dateTo) return false
  const day = String(iso).slice(0, 10)
  return day >= dateFrom && day <= dateTo
}

export function completionTimestamp(row) {
  return row?.closed_at || row?.verified_at || row?.work_end_at || null
}

export function classifyPmCompliance(row, now = new Date()) {
  const dueRaw = row?.scheduled_due || row?.scheduled_at || row?.planned_end_at || null
  const dueDay = dueRaw ? String(dueRaw).slice(0, 10) : null
  const completedAt = completionTimestamp(row)
  if (completedAt) {
    if (!dueDay) return 'on_time'
    const completedDay = String(completedAt).slice(0, 10)
    return completedDay <= dueDay ? 'on_time' : 'late'
  }
  if (!dueDay) return 'pending'
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const grace = Math.max(0, Number(row?.grace_days) || 0)
  const limit = new Date(`${dueDay}T00:00:00`)
  if (!Number.isNaN(limit.getTime())) limit.setDate(limit.getDate() + grace)
  const limitDay = Number.isNaN(limit.getTime())
    ? dueDay
    : `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, '0')}-${String(limit.getDate()).padStart(2, '0')}`
  if (today > limitDay) return 'overdue'
  if (today < dueDay) return 'pending'
  return 'pending'
}

export function complianceLabel(key) {
  if (key === 'on_time') return 'On Time'
  if (key === 'late') return 'Late'
  if (key === 'overdue') return 'Overdue'
  if (key === 'pending') return 'Pending'
  return key || '—'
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

export function trendByMonth(rows = [], dateFn) {
  const counts = new Map()
  for (const row of rows) {
    const raw = dateFn(row)
    if (!raw) continue
    const month = String(raw).slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    counts.set(month, (counts.get(month) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function buildPmScheduleKpis(rows = [], completedWoCount = 0) {
  let active = 0
  let due = 0
  let upcoming = 0
  let overdue = 0
  for (const row of rows) {
    const bucket = row.schedule_bucket || classifyPmScheduleBucket(row)
    const status = String(row.status || '')
    if (status !== 'inactive') active += 1
    if (bucket === 'due') due += 1
    else if (bucket === 'upcoming') upcoming += 1
    else if (bucket === 'overdue') overdue += 1
  }
  return [
    { key: 'active_plans', label: 'Total Active PM Plans', value: active },
    { key: 'due', label: 'Due This Period', value: due },
    { key: 'upcoming', label: 'Upcoming PM', value: upcoming },
    { key: 'overdue', label: 'Overdue PM', value: overdue },
    { key: 'completed_wo', label: 'Completed PM Work Orders', value: completedWoCount },
  ]
}

export function buildPmComplianceKpis(rows = []) {
  let onTime = 0
  let late = 0
  let overdue = 0
  let pending = 0
  for (const row of rows) {
    const key = row.compliance_key || classifyPmCompliance(row)
    if (key === 'on_time') onTime += 1
    else if (key === 'late') late += 1
    else if (key === 'overdue') overdue += 1
    else pending += 1
  }
  const eligible = rows.length
  return [
    { key: 'due', label: 'PM Occurrences Due', value: eligible },
    { key: 'on_time', label: 'Completed On Time', value: onTime },
    { key: 'late', label: 'Completed Late', value: late },
    { key: 'pending_overdue', label: 'Pending / Overdue', value: pending + overdue },
    { key: 'compliance_rate', label: 'PM Compliance %', value: pct(onTime, eligible) },
  ]
}

export function buildPmVsBreakdownKpis(rows = []) {
  let pm = 0
  let breakdown = 0
  let downtime = 0
  let hoursKnown = 0
  for (const row of rows) {
    if (row.is_pm) pm += 1
    if (row.is_breakdown) {
      breakdown += 1
      if (row.breakdown_hours != null && row.breakdown_hours !== '' && !Number.isNaN(Number(row.breakdown_hours))) {
        downtime += Number(row.breakdown_hours)
        hoursKnown += 1
      }
    }
  }
  const denom = pm + breakdown
  return [
    { key: 'pm_count', label: 'Total PM Work Orders', value: pm },
    { key: 'breakdown_count', label: 'Total Breakdown Work Orders', value: breakdown },
    { key: 'pm_pct', label: 'PM Work Order %', value: pct(pm, denom) },
    { key: 'breakdown_pct', label: 'Breakdown Work Order %', value: pct(breakdown, denom) },
    {
      key: 'downtime_hours',
      label: 'Total Recorded Breakdown Hours',
      value: hoursKnown ? round1(downtime) : null,
      display: hoursKnown ? String(round1(downtime)) : '—',
    },
  ]
}

export function departmentComplianceRates(rows = []) {
  const byDept = new Map()
  for (const row of rows) {
    const dept = row.department || '—'
    if (!byDept.has(dept)) byDept.set(dept, { total: 0, onTime: 0 })
    const bucket = byDept.get(dept)
    bucket.total += 1
    if ((row.compliance_key || classifyPmCompliance(row)) === 'on_time') bucket.onTime += 1
  }
  return [...byDept.entries()]
    .map(([label, stats]) => ({ label, count: pct(stats.onTime, stats.total) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 12)
}
