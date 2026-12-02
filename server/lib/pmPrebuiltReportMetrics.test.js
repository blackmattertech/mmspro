import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPmComplianceKpis,
  buildPmScheduleKpis,
  buildPmVsBreakdownKpis,
  classifyPmCompliance,
  classifyPmScheduleBucket,
  formatPmFrequency,
  nextDueMeterReading,
  scheduleTypeLabel,
} from './pmPrebuiltReportMetrics.js'

test('schedule labels and frequency/meter helpers', () => {
  assert.equal(scheduleTypeLabel('calendar'), 'Calendar')
  assert.equal(scheduleTypeLabel('reading'), 'Meter')
  assert.equal(scheduleTypeLabel('both'), 'Whichever comes first')
  assert.equal(formatPmFrequency({ schedule_type: 'calendar', every_n: 2 }, { calendar_unit: 'month' }), 'Every 2 months')
  assert.equal(nextDueMeterReading({ last_reading: 100, reading_interval: 50 }), 150)
})

test('schedule bucket uses overdue vs due vs upcoming', () => {
  const now = new Date('2026-12-10T00:00:00')
  assert.equal(classifyPmScheduleBucket({
    status: 'active',
    next_due_at: '2026-12-01',
    grace_days: 0,
  }, now), 'overdue')
  assert.equal(classifyPmScheduleBucket({
    status: 'active',
    next_due_at: '2026-12-10',
    grace_days: 2,
  }, now), 'due')
  assert.equal(classifyPmScheduleBucket({
    status: 'active',
    next_due_at: '2026-12-20',
    grace_days: 0,
  }, now), 'upcoming')
  assert.equal(classifyPmScheduleBucket({ status: 'inactive', next_due_at: '2026-12-01' }, now), 'inactive')
})

test('schedule KPIs', () => {
  const kpis = buildPmScheduleKpis([
    { status: 'active', schedule_bucket: 'due' },
    { status: 'active', schedule_bucket: 'upcoming' },
    { status: 'overdue', schedule_bucket: 'overdue' },
    { status: 'inactive', schedule_bucket: 'inactive' },
  ], 7)
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.active_plans, 3)
  assert.equal(byKey.due, 1)
  assert.equal(byKey.upcoming, 1)
  assert.equal(byKey.overdue, 1)
  assert.equal(byKey.completed_wo, 7)
})

test('compliance classification and KPIs', () => {
  const now = new Date('2026-12-10T00:00:00')
  assert.equal(classifyPmCompliance({
    scheduled_due: '2026-12-08',
    closed_at: '2026-12-07T10:00:00.000Z',
  }, now), 'on_time')
  assert.equal(classifyPmCompliance({
    scheduled_due: '2026-12-08',
    closed_at: '2026-12-09T10:00:00.000Z',
  }, now), 'late')
  assert.equal(classifyPmCompliance({
    scheduled_due: '2026-12-01',
    grace_days: 0,
  }, now), 'overdue')
  assert.equal(classifyPmCompliance({
    scheduled_due: '2026-12-20',
  }, now), 'pending')

  const kpis = buildPmComplianceKpis([
    { compliance_key: 'on_time' },
    { compliance_key: 'late' },
    { compliance_key: 'overdue' },
    { compliance_key: 'pending' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.due, 4)
  assert.equal(byKey.on_time, 1)
  assert.equal(byKey.late, 1)
  assert.equal(byKey.pending_overdue, 2)
  assert.equal(byKey.compliance_rate, 25)
})

test('PM vs breakdown KPIs exclude unrelated and leave missing hours as —', () => {
  const kpis = buildPmVsBreakdownKpis([
    { is_pm: true, is_breakdown: false },
    { is_pm: true, is_breakdown: false },
    { is_pm: false, is_breakdown: true, breakdown_hours: 3 },
    { is_pm: false, is_breakdown: true, breakdown_hours: null },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.pm_count, 2)
  assert.equal(byKey.breakdown_count, 2)
  assert.equal(byKey.pm_pct, 50)
  assert.equal(byKey.breakdown_pct, 50)
  assert.equal(byKey.downtime_hours, 3)
})
