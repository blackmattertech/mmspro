import test from 'node:test'
import assert from 'node:assert/strict'
import {
  agingBucketForDays,
  agingDaysFrom,
  buildWoBacklogKpis,
  buildWoBreakdownKpis,
  buildWoCompletionKpis,
  buildWoSummaryKpis,
  classifyCompletion,
  phaseForStatus,
} from './woPrebuiltReportMetrics.js'

const phaseMap = {
  assigned: 'open',
  accepted: 'open',
  started: 'in_progress',
  in_progress: 'in_progress',
  waiting_material: 'waiting',
  completed: 'done',
  verified: 'done',
  closed: 'closed',
}

test('summary KPIs use phase maps without double-counting phases', () => {
  const now = new Date('2026-12-10T00:00:00.000Z')
  const kpis = buildWoSummaryKpis([
    { status: 'assigned' },
    { status: 'in_progress' },
    { status: 'waiting_material' },
    { status: 'completed' },
    { status: 'assigned', planned_end_at: '2026-12-01T00:00:00.000Z' },
  ], phaseMap, now)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 5)
  assert.equal(byKey.open, 2)
  assert.equal(byKey.in_progress, 2)
  assert.equal(byKey.completed, 1)
  assert.equal(byKey.overdue, 1)
})

test('aging buckets and backlog KPIs', () => {
  assert.equal(agingBucketForDays(2).id, '0-3')
  assert.equal(agingBucketForDays(10).id, '8-15')
  assert.equal(agingBucketForDays(40).id, '30-plus')
  assert.equal(agingDaysFrom('2026-12-01T00:00:00.000Z', new Date('2026-12-05T12:00:00.000Z')), 4)

  const kpis = buildWoBacklogKpis([
    { created_at: '2026-12-01T00:00:00.000Z', days_outstanding: 9, priority: 'high', planned_end_at: '2026-11-01T00:00:00.000Z' },
    { created_at: '2026-12-04T00:00:00.000Z', days_outstanding: 1, priority: 'low' },
  ], new Date('2026-12-10T00:00:00.000Z'))
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total_open, 2)
  assert.equal(byKey.overdue, 1)
  assert.equal(byKey.critical_pending, 1)
  assert.equal(byKey.oldest, 9)
})

test('completion classification and KPIs', () => {
  assert.equal(classifyCompletion({
    work_end_at: '2026-12-02T00:00:00.000Z',
    planned_end_at: '2026-12-03T00:00:00.000Z',
  }), 'on_time')
  assert.equal(classifyCompletion({
    closed_at: '2026-12-05T00:00:00.000Z',
    planned_end_at: '2026-12-03T00:00:00.000Z',
  }), 'late')
  assert.equal(classifyCompletion({
    work_end_at: '2026-12-02T00:00:00.000Z',
  }), 'no_due_date')

  const kpis = buildWoCompletionKpis([
    { work_end_at: '2026-12-02T00:00:00.000Z', planned_end_at: '2026-12-03T00:00:00.000Z', completion_classification: 'on_time' },
    { closed_at: '2026-12-05T00:00:00.000Z', planned_end_at: '2026-12-03T00:00:00.000Z', completion_classification: 'late' },
    { work_end_at: '2026-12-02T00:00:00.000Z', completion_classification: 'no_due_date' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.completed, 3)
  assert.equal(byKey.on_time, 1)
  assert.equal(byKey.late, 1)
  assert.equal(byKey.completion_rate, 100)
  assert.equal(byKey.on_time_rate, 50)
})

test('breakdown KPIs leave missing hours as unavailable', () => {
  const kpis = buildWoBreakdownKpis([
    { equipment_id: 'e1', department: 'Mechanical', breakdown_hours: 4, breakdown_start_at: '2026-12-01', breakdown_end_at: '2026-12-01', status: 'closed' },
    { equipment_id: 'e2', department: 'Production', breakdown_hours: null, breakdown_start_at: '2026-12-02', breakdown_end_at: null, status: 'in_progress' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.incidents, 2)
  assert.equal(byKey.downtime_hours, 4)
  assert.equal(byKey.affected_assets, 2)
  assert.equal(byKey.open_breakdowns, 1)
  assert.equal(byKey.top_department, 'Mechanical')
  assert.equal(phaseForStatus('waiting_material', phaseMap), 'waiting')
})
