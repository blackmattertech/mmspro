import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTaskSummaryKpis,
  classifyTaskBucket,
  isTaskOverdue,
  taskTypeLabel,
} from './taskPrebuiltReportMetrics.js'

const now = new Date('2026-12-15T12:00:00Z')

test('classifyTaskBucket uses terminal flag and cancelled-like names', () => {
  assert.equal(classifyTaskBucket({ name: 'Open', is_terminal: false }), 'open')
  assert.equal(classifyTaskBucket({ name: 'In Progress', is_terminal: false }), 'in_progress')
  assert.equal(classifyTaskBucket({ name: 'Waiting', is_terminal: false }), 'in_progress')
  assert.equal(classifyTaskBucket({ name: 'Review', is_terminal: false }), 'in_progress')
  assert.equal(classifyTaskBucket({ name: 'Completed', is_terminal: true }), 'completed')
  assert.equal(classifyTaskBucket({ name: 'Cancelled', is_terminal: true }), 'cancelled')
  assert.equal(classifyTaskBucket({ name: 'Archived', is_terminal: true }), 'cancelled')
})

test('overdue requires due date, non-terminal status', () => {
  assert.equal(isTaskOverdue({ due_date: '2026-12-01' }, { is_terminal: false }, now), true)
  assert.equal(isTaskOverdue({ due_date: '2026-12-20' }, { is_terminal: false }, now), false)
  assert.equal(isTaskOverdue({ due_date: null }, { is_terminal: false }, now), false)
  assert.equal(isTaskOverdue({ due_date: '2026-12-01' }, { is_terminal: true }, now), false)
})

test('summary KPIs count unique rows and exclude cancelled from completed', () => {
  const kpis = buildTaskSummaryKpis([
    { bucket: 'open', due_date: '2026-12-01', is_overdue: true },
    { bucket: 'in_progress', due_date: '2026-12-20', is_overdue: false },
    { bucket: 'completed', due_date: '2026-12-01', is_overdue: false },
    { bucket: 'cancelled', due_date: '2026-12-01', is_overdue: false },
  ], now)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 4)
  assert.equal(byKey.open, 1)
  assert.equal(byKey.in_progress, 1)
  assert.equal(byKey.completed, 1)
  assert.equal(byKey.overdue, 1)
})

test('task type labels', () => {
  assert.equal(taskTypeLabel('one_time'), 'One-time')
  assert.equal(taskTypeLabel('recurring'), 'Recurring')
})
