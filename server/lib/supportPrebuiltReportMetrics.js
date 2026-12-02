/**
 * Pure KPI / chart helpers for Support Ticket prebuilt reports.
 * Reuses responseSnapshot / resolutionSnapshot from shared support ticket rules.
 */

import {
  ACTIVE_TICKET_STATUSES,
  formatDuration,
  priorityLabel,
  responseSnapshot,
  resolutionSnapshot,
  statusLabel,
} from '../shared/supportTickets.js'

const ACTIVE = new Set(ACTIVE_TICKET_STATUSES)

export function isOpenTicketStatus(status) {
  return ACTIVE.has(String(status || ''))
}

export function isResolvedTicketStatus(status) {
  return status === 'resolved' || status === 'closed'
}

/**
 * Overdue matches support_ticket_summary.breached:
 * open/in_progress, not paused, resolution due in the past.
 */
export function isTicketOverdue(ticket, now = new Date()) {
  const status = ticket?.status
  if (status !== 'open' && status !== 'in_progress') return false
  if (ticket?.sla_paused_at) return false
  const due = new Date(ticket?.sla_due_at)
  if (Number.isNaN(due.getTime())) return false
  return due.getTime() < now.getTime()
}

export function evaluateTicketSla(ticket, now = new Date()) {
  const response = responseSnapshot(ticket, now)
  const resolution = resolutionSnapshot(ticket, now)

  const responseBreached = response.state === 'breached' || response.state === 'missed'
  const resolutionBreached = resolution.state === 'breached'
  // Unknown clocks (invalid due) → not applicable
  const responseUnknown = response.state === 'unknown'
  const resolutionUnknown = resolution.state === 'unknown'

  let slaStatus = 'within_sla'
  if (responseUnknown && resolutionUnknown) slaStatus = 'not_applicable'
  else if (responseBreached || resolutionBreached) slaStatus = 'breached'
  else if (
    (response.state === 'ok' || response.state === 'risk' || response.state === 'met' || response.state === 'done')
    && (resolution.state === 'ok' || resolution.state === 'risk' || resolution.state === 'done')
  ) {
    slaStatus = 'within_sla'
  } else if (responseUnknown || resolutionUnknown) {
    slaStatus = 'not_applicable'
  }

  return {
    response,
    resolution,
    response_breached: responseBreached,
    resolution_breached: resolutionBreached,
    sla_status: slaStatus,
  }
}

export function slaStatusLabel(key) {
  if (key === 'within_sla') return 'Within SLA'
  if (key === 'breached') return 'SLA Breached'
  if (key === 'not_applicable') return 'SLA Not Applicable'
  return key || '—'
}

export function resolutionTimeLabel(ticket) {
  if (!ticket?.resolved_at || !ticket?.created_at) return '—'
  const start = new Date(ticket.created_at).getTime()
  const end = new Date(ticket.resolved_at).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—'
  return formatDuration(end - start)
}

export function buildSupportTicketSummaryKpis(rows = [], now = new Date()) {
  let open = 0
  let resolved = 0
  let overdue = 0
  let responseBreached = 0
  let resolutionBreached = 0

  for (const row of rows) {
    const status = row.status_key || row.status
    if (isOpenTicketStatus(status)) open += 1
    if (isResolvedTicketStatus(status)) resolved += 1
    if (row.is_overdue != null ? row.is_overdue : isTicketOverdue(row, now)) overdue += 1
    if (row.response_breached) responseBreached += 1
    if (row.resolution_breached) resolutionBreached += 1
  }

  return [
    { key: 'total', label: 'Total Tickets', value: rows.length },
    { key: 'open', label: 'Open Tickets', value: open },
    { key: 'resolved', label: 'Resolved / Closed Tickets', value: resolved },
    { key: 'overdue', label: 'Overdue Tickets', value: overdue },
    { key: 'response_breached', label: 'Response SLA Breached', value: responseBreached },
    { key: 'resolution_breached', label: 'Resolution SLA Breached', value: resolutionBreached },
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

export function slaPerformanceChart(rows = []) {
  let within = 0
  let breached = 0
  let na = 0
  for (const row of rows) {
    const key = row.sla_status_key || row.sla_status
    if (key === 'breached' || key === 'SLA Breached') breached += 1
    else if (key === 'not_applicable' || key === 'SLA Not Applicable') na += 1
    else within += 1
  }
  return [
    { label: 'Within SLA', count: within },
    { label: 'SLA Breached', count: breached },
    { label: 'SLA Not Applicable', count: na },
  ].filter((row) => row.count > 0)
}

export { statusLabel, priorityLabel }
