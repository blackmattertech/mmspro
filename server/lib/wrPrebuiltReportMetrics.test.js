import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildWrApprovalKpis,
  buildWrSummaryKpis,
  approvalDurationHours,
  approvalTrendByDay,
  chartCountsByKey,
  tallyWrApprovalMetrics,
  tallyWrSummaryMetrics,
} from './wrPrebuiltReportMetrics.js'

const sampleRows = [
  { status: 'pending_approval', request_date: '2026-12-01' },
  { status: 'need_info', request_date: '2026-12-01' },
  { status: 'approved', request_date: '2026-12-01', manual_work_order_id: 'wo-1', approved_at: '2026-12-02T12:00:00.000Z' },
  { status: 'approved', request_date: '2026-12-01', linked_wo_number: 'WO-1', approved_at: '2026-12-03T00:00:00.000Z' },
  { status: 'rejected', request_date: '2026-12-01' },
  { status: 'cancelled', request_date: '2026-12-01' },
  { status: 'submitted', request_date: '2026-12-01' },
]

test('summary KPIs do not treat converted as a status key', () => {
  const kpis = buildWrSummaryKpis(sampleRows)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 7)
  assert.equal(byKey.pending_approval, 2)
  assert.equal(byKey.approved, 2)
  assert.equal(byKey.rejected, 1)
  assert.equal(byKey.converted, 2)
})

test('approval metrics compute rates and exclude cancelled from approval denominator', () => {
  const metrics = tallyWrApprovalMetrics(sampleRows)
  assert.equal(metrics.submitted_denominator, 6)
  assert.equal(metrics.approval_rate, 33.3)
  assert.equal(metrics.rejection_rate, 16.7)
  assert.equal(metrics.conversion_rate, 100)
  assert.equal(metrics.converted, 2)
  assert.equal(metrics.not_converted, 5)
})

test('average approval time uses request_date when submitted_at missing', () => {
  const hours = approvalDurationHours({
    request_date: '2026-12-01',
    approved_at: '2026-12-02T12:00:00.000Z',
  })
  assert.equal(hours, 36)
})

test('average approval time prefers submitted_at and skips invalid pairs', () => {
  assert.equal(approvalDurationHours({
    submitted_at: '2026-12-01T10:00:00.000Z',
    approved_at: '2026-12-01T13:00:00.000Z',
  }), 3)
  assert.equal(approvalDurationHours({
    request_date: '2026-12-02',
    approved_at: '2026-12-01T00:00:00.000Z',
  }), null)
  assert.equal(approvalDurationHours({ request_date: '2026-12-01' }), null)
})

test('approval KPIs include rate cards', () => {
  const kpis = buildWrApprovalKpis([
    {
      status: 'approved',
      request_date: '2026-12-01',
      submitted_at: '2026-12-01T00:00:00.000Z',
      approved_at: '2026-12-01T10:00:00.000Z',
      manual_work_order_id: 'x',
    },
    { status: 'rejected', request_date: '2026-12-01' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.approval_rate, 50)
  assert.equal(byKey.rejection_rate, 50)
  assert.equal(byKey.conversion_rate, 100)
  assert.equal(byKey.avg_approval_hours, 10)
})

test('chart helpers group and trend approvals', () => {
  const byPriority = chartCountsByKey([
    { priority: 'high' },
    { priority: 'high' },
    { priority: 'low' },
  ], (row) => row.priority)
  assert.deepEqual(byPriority, [
    { label: 'high', count: 2 },
    { label: 'low', count: 1 },
  ])

  const trend = approvalTrendByDay([
    { approved_at: '2026-12-02T01:00:00.000Z' },
    { approved_at: '2026-12-02T05:00:00.000Z' },
    { approved_at: '2026-12-01T00:00:00.000Z' },
    { approved_at: null },
  ])
  assert.deepEqual(trend, [
    { label: '2026-12-01', count: 1 },
    { label: '2026-12-02', count: 2 },
  ])
})

test('tallyWrSummaryMetrics handles empty input', () => {
  assert.deepEqual(tallyWrSummaryMetrics(), {
    total: 0,
    pending_approval: 0,
    approved: 0,
    rejected: 0,
    converted: 0,
  })
})
