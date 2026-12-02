import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSupportTicketSummaryKpis,
  evaluateTicketSla,
  isTicketOverdue,
  resolutionTimeLabel,
} from './supportPrebuiltReportMetrics.js'

const NOW = new Date('2026-11-05T10:00:00.000Z')

function ticket(overrides = {}) {
  return {
    status: 'open',
    priority: 'critical',
    created_at: '2026-11-05T08:00:00.000Z',
    sla_due_at: '2026-11-05T12:00:00.000Z',
    first_response_due_at: '2026-11-05T08:30:00.000Z',
    first_response_at: null,
    sla_paused_at: null,
    resolved_at: null,
    closed_at: null,
    ...overrides,
  }
}

test('overdue matches open/in_progress past resolution due and not paused', () => {
  assert.equal(isTicketOverdue(ticket({ sla_due_at: '2026-11-05T09:00:00.000Z' }), NOW), true)
  assert.equal(isTicketOverdue(ticket({ status: 'waiting_customer', sla_due_at: '2026-11-05T09:00:00.000Z' }), NOW), false)
  assert.equal(isTicketOverdue(ticket({
    sla_due_at: '2026-11-05T09:00:00.000Z',
    sla_paused_at: '2026-11-05T09:30:00.000Z',
  }), NOW), false)
  assert.equal(isTicketOverdue(ticket({ status: 'resolved', sla_due_at: '2026-11-05T09:00:00.000Z' }), NOW), false)
})

test('evaluateTicketSla reuses response and resolution snapshot states', () => {
  const openOk = evaluateTicketSla(ticket({
    first_response_due_at: '2026-11-05T10:30:00.000Z',
    sla_due_at: '2026-11-05T14:00:00.000Z',
  }), NOW)
  assert.equal(openOk.sla_status, 'within_sla')
  assert.equal(openOk.response_breached, false)
  assert.equal(openOk.resolution_breached, false)

  const responseBreached = evaluateTicketSla(ticket({
    first_response_due_at: '2026-11-05T09:00:00.000Z',
  }), NOW)
  assert.equal(responseBreached.response_breached, true)
  assert.equal(responseBreached.sla_status, 'breached')

  const resolutionBreached = evaluateTicketSla(ticket({
    first_response_at: '2026-11-05T08:10:00.000Z',
    sla_due_at: '2026-11-05T09:00:00.000Z',
  }), NOW)
  assert.equal(resolutionBreached.resolution_breached, true)

  const missed = evaluateTicketSla(ticket({
    status: 'resolved',
    resolved_at: '2026-11-05T09:00:00.000Z',
    first_response_at: null,
  }), NOW)
  assert.equal(missed.response_breached, true)
  assert.equal(missed.response.state, 'missed')
})

test('KPIs distinguish response and resolution breaches', () => {
  const kpis = buildSupportTicketSummaryKpis([
    {
      status_key: 'open',
      is_overdue: true,
      response_breached: true,
      resolution_breached: true,
    },
    {
      status_key: 'resolved',
      is_overdue: false,
      response_breached: false,
      resolution_breached: false,
    },
    {
      status_key: 'closed',
      is_overdue: false,
      response_breached: true,
      resolution_breached: false,
    },
  ], NOW)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 3)
  assert.equal(byKey.open, 1)
  assert.equal(byKey.resolved, 2)
  assert.equal(byKey.overdue, 1)
  assert.equal(byKey.response_breached, 2)
  assert.equal(byKey.resolution_breached, 1)
})

test('resolution time uses created_at to resolved_at only', () => {
  assert.equal(resolutionTimeLabel({
    created_at: '2026-11-05T08:00:00.000Z',
    resolved_at: '2026-11-05T10:00:00.000Z',
  }), '2h 0m')
  assert.equal(resolutionTimeLabel({ created_at: '2026-11-05T08:00:00.000Z' }), '—')
})
