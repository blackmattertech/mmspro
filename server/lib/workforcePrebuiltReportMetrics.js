/** Pure KPI / chart helpers for Workforce prebuilt reports. */

import {
  dueTimestamp,
  isTerminalPhase,
  phaseForStatus,
} from './woPrebuiltReportMetrics.js'

export function isCancelledStatus(status) {
  return String(status || '').toLowerCase() === 'cancelled'
}

/**
 * Phase bucket for assignment KPIs.
 * Cancelled is excluded from open / in_progress / completed.
 * Overdue is tracked separately (can overlap open / in_progress).
 */
export function phaseBucketForAssignment(row, phaseMap = {}) {
  if (isCancelledStatus(row?.status)) return 'cancelled'
  const phase = phaseForStatus(row?.status, phaseMap)
  if (phase === 'done' || phase === 'closed') return 'completed'
  if (phase === 'in_progress' || phase === 'waiting') return 'in_progress'
  if (phase === 'open') return 'open'
  return 'open'
}

export function isAssignmentOverdue(row, phaseMap = {}, now = new Date()) {
  if (isCancelledStatus(row?.status)) return false
  const phase = phaseForStatus(row?.status, phaseMap)
  if (isTerminalPhase(phase)) return false
  const dueAt = dueTimestamp(row)
  if (!dueAt) return false
  return new Date(dueAt) < now
}

/**
 * Aggregate one technician's unique work-order rows into workload counters.
 */
export function tallyTechnicianWorkload(rows = [], phaseMap = {}, now = new Date()) {
  let open = 0
  let inProgress = 0
  let completed = 0
  let overdue = 0
  let latestAssignment = null

  for (const row of rows) {
    const assignedAt = row.assigned_at || row.assignment_created_at || null
    if (assignedAt && (!latestAssignment || String(assignedAt) > String(latestAssignment))) {
      latestAssignment = assignedAt
    }
    const bucket = phaseBucketForAssignment(row, phaseMap)
    if (bucket === 'open') open += 1
    else if (bucket === 'in_progress') inProgress += 1
    else if (bucket === 'completed') completed += 1

    if (isAssignmentOverdue(row, phaseMap, now)) overdue += 1
  }

  return {
    total: rows.length,
    open,
    in_progress: inProgress,
    completed,
    overdue,
    latest_assignment_at: latestAssignment,
  }
}

/**
 * Summary KPIs: unique work orders for totals; assignment-phase counts from unique WOs.
 */
export function buildTechnicianWorkloadKpis(uniqueWoRows = [], technicianCount = 0, phaseMap = {}, now = new Date()) {
  let open = 0
  let inProgress = 0
  let completed = 0
  let overdue = 0

  for (const row of uniqueWoRows) {
    const bucket = phaseBucketForAssignment(row, phaseMap)
    if (bucket === 'open') open += 1
    else if (bucket === 'in_progress') inProgress += 1
    else if (bucket === 'completed') completed += 1
    if (isAssignmentOverdue(row, phaseMap, now)) overdue += 1
  }

  return [
    { key: 'total_assigned', label: 'Total Assigned Work Orders', value: uniqueWoRows.length },
    { key: 'technicians', label: 'Technicians Assigned', value: technicianCount },
    { key: 'open', label: 'Open Assignments', value: open },
    { key: 'in_progress', label: 'In Progress Assignments', value: inProgress },
    { key: 'completed', label: 'Completed Assignments', value: completed },
    { key: 'overdue', label: 'Overdue Assignments', value: overdue },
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

export function workloadBars(techRows = [], { limit = 12, valueKey = 'total_assigned' } = {}) {
  return [...techRows]
    .map((row) => ({
      label: row.technician_name || row.name || '—',
      count: Number(row[valueKey]) || 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

export function statusDistributionFromUniqueWos(uniqueWoRows = [], phaseMap = {}, now = new Date()) {
  // Mutually exclusive segments so donut totals match unique WO count.
  // Overdue takes precedence over open / in_progress.
  let open = 0
  let inProgress = 0
  let completed = 0
  let overdue = 0
  for (const row of uniqueWoRows) {
    const bucket = phaseBucketForAssignment(row, phaseMap)
    if (bucket === 'completed' || bucket === 'cancelled') {
      if (bucket === 'completed') completed += 1
      continue
    }
    if (isAssignmentOverdue(row, phaseMap, now)) {
      overdue += 1
      continue
    }
    if (bucket === 'in_progress') inProgress += 1
    else open += 1
  }
  return [
    { label: 'Open', count: open },
    { label: 'In Progress', count: inProgress },
    { label: 'Completed', count: completed },
    { label: 'Overdue', count: overdue },
  ].filter((row) => row.count > 0)
}
