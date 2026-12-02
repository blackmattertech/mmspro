import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTechnicianWorkloadKpis,
  isAssignmentOverdue,
  phaseBucketForAssignment,
  statusDistributionFromUniqueWos,
  tallyTechnicianWorkload,
  workloadBars,
} from './workforcePrebuiltReportMetrics.js'

const now = new Date('2026-12-15T12:00:00Z')
const phaseMap = {
  assigned: 'open',
  started: 'in_progress',
  waiting_material: 'waiting',
  completed: 'done',
  closed: 'closed',
  cancelled: 'closed',
}

test('phase buckets exclude cancelled from open/completed', () => {
  assert.equal(phaseBucketForAssignment({ status: 'assigned' }, phaseMap), 'open')
  assert.equal(phaseBucketForAssignment({ status: 'started' }, phaseMap), 'in_progress')
  assert.equal(phaseBucketForAssignment({ status: 'waiting_material' }, phaseMap), 'in_progress')
  assert.equal(phaseBucketForAssignment({ status: 'completed' }, phaseMap), 'completed')
  assert.equal(phaseBucketForAssignment({ status: 'closed' }, phaseMap), 'completed')
  assert.equal(phaseBucketForAssignment({ status: 'cancelled' }, phaseMap), 'cancelled')
})

test('overdue requires past due, non-terminal, not cancelled', () => {
  assert.equal(isAssignmentOverdue({
    status: 'assigned',
    planned_end_at: '2026-12-01T00:00:00Z',
  }, phaseMap, now), true)

  assert.equal(isAssignmentOverdue({
    status: 'completed',
    planned_end_at: '2026-12-01T00:00:00Z',
  }, phaseMap, now), false)

  assert.equal(isAssignmentOverdue({
    status: 'cancelled',
    planned_end_at: '2026-12-01T00:00:00Z',
  }, phaseMap, now), false)

  assert.equal(isAssignmentOverdue({
    status: 'started',
    planned_end_at: '2026-12-20T00:00:00Z',
  }, phaseMap, now), false)
})

test('technician tally counts one assignment per WO and tracks overdue separately', () => {
  const tallies = tallyTechnicianWorkload([
    { status: 'assigned', planned_end_at: '2026-12-01T00:00:00Z', assigned_at: '2026-12-02' },
    { status: 'started', planned_end_at: '2026-12-20T00:00:00Z', assigned_at: '2026-12-10' },
    { status: 'completed', planned_end_at: '2026-12-01T00:00:00Z', assigned_at: '2026-12-05' },
    { status: 'cancelled', planned_end_at: '2026-12-01T00:00:00Z', assigned_at: '2026-12-03' },
  ], phaseMap, now)

  assert.equal(tallies.total, 4)
  assert.equal(tallies.open, 1)
  assert.equal(tallies.in_progress, 1)
  assert.equal(tallies.completed, 1)
  assert.equal(tallies.overdue, 1)
  assert.equal(tallies.latest_assignment_at, '2026-12-10')
})

test('summary KPIs use unique work orders for totals', () => {
  const kpis = buildTechnicianWorkloadKpis([
    { id: 'wo1', status: 'assigned', planned_end_at: '2026-12-01T00:00:00Z' },
    { id: 'wo2', status: 'started' },
    { id: 'wo3', status: 'closed' },
  ], 2, phaseMap, now)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total_assigned, 3)
  assert.equal(byKey.technicians, 2)
  assert.equal(byKey.open, 1)
  assert.equal(byKey.in_progress, 1)
  assert.equal(byKey.completed, 1)
  assert.equal(byKey.overdue, 1)
})

test('workload bars sort by assigned count', () => {
  const bars = workloadBars([
    { technician_name: 'Alex', total_assigned: 2 },
    { technician_name: 'Blake', total_assigned: 5 },
  ])
  assert.deepEqual(bars.map((row) => row.label), ['Blake', 'Alex'])
})

test('status distribution segments are mutually exclusive', () => {
  const segments = statusDistributionFromUniqueWos([
    { id: 'wo1', status: 'assigned', planned_end_at: '2026-12-01T00:00:00Z' },
    { id: 'wo2', status: 'started', planned_end_at: '2026-12-20T00:00:00Z' },
    { id: 'wo3', status: 'closed' },
    { id: 'wo4', status: 'cancelled', planned_end_at: '2026-12-01T00:00:00Z' },
  ], phaseMap, now)
  const byLabel = Object.fromEntries(segments.map((row) => [row.label, row.count]))
  assert.equal(byLabel.Overdue, 1)
  assert.equal(byLabel['In Progress'], 1)
  assert.equal(byLabel.Completed, 1)
  assert.equal(byLabel.Open, undefined)
  const total = segments.reduce((sum, row) => sum + row.count, 0)
  assert.equal(total, 3)
})
