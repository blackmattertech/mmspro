import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildVendorActivityKpis,
  classifyVendorWoBucket,
  expenseBarsByVendor,
  tallyVendorActivity,
  workOrdersByVendorBars,
} from './vendorPrebuiltReportMetrics.js'

const phaseMap = {
  assigned: 'open',
  started: 'in_progress',
  waiting_material: 'waiting',
  completed: 'done',
  closed: 'closed',
  cancelled: 'closed',
}

test('WO bucket treats backlog as open and excludes cancelled from completed', () => {
  assert.equal(classifyVendorWoBucket({ status: 'assigned' }, phaseMap), 'open')
  assert.equal(classifyVendorWoBucket({ status: 'started' }, phaseMap), 'open')
  assert.equal(classifyVendorWoBucket({ status: 'completed' }, phaseMap), 'completed')
  assert.equal(classifyVendorWoBucket({ status: 'cancelled' }, phaseMap), 'cancelled')
})

test('tally keeps expenses per currency and never invents zeros as completed cost', () => {
  const tallies = tallyVendorActivity([
    { status: 'assigned', created_at: '2026-12-01', vendor_expense: 100, vendor_currency: 'INR' },
    { status: 'completed', created_at: '2026-12-10', vendor_expense: 20, vendor_currency: 'USD' },
    { status: 'started', created_at: '2026-12-05' },
  ], phaseMap)

  assert.equal(tallies.total_work_orders, 3)
  assert.equal(tallies.open_work_orders, 2)
  assert.equal(tallies.completed_work_orders, 1)
  assert.equal(tallies.last_work_order_at, '2026-12-10')
  assert.equal(tallies.expenses.length, 2)
  assert.match(tallies.recorded_expense_display, /INR/)
  assert.match(tallies.recorded_expense_display, /USD/)
  assert.equal(tallies.primary_expense, null)
})

test('KPIs count unique vendors and do not sum mixed currencies', () => {
  const { kpis, by_currency: byCurrency } = buildVendorActivityKpis([
    {
      vendor_status: 'Active',
      _is_active: true,
      total_work_orders: 2,
      _expenses: [{ currency: 'INR', total: 100 }],
    },
    {
      vendor_status: 'Inactive',
      _is_active: false,
      total_work_orders: 0,
      _expenses: [],
    },
    {
      vendor_status: 'Active',
      _is_active: true,
      total_work_orders: 1,
      _expenses: [{ currency: 'USD', total: 20 }],
    },
  ], 3)

  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total_vendors, 3)
  assert.equal(byKey.active_vendors, 2)
  assert.equal(byKey.vendors_with_wo, 2)
  assert.equal(byKey.total_vendor_wo, 3)
  assert.match(String(byKey.recorded_expense), /INR/)
  assert.match(String(byKey.recorded_expense), /USD/)
  assert.equal(byCurrency.length, 2)
})

test('expense bars only render for a single currency set', () => {
  assert.equal(expenseBarsByVendor([
    { vendor_name: 'A', _expenses: [{ currency: 'INR', total: 10 }] },
    { vendor_name: 'B', _expenses: [{ currency: 'USD', total: 5 }] },
  ]).length, 0)

  const bars = expenseBarsByVendor([
    { vendor_name: 'A', _expenses: [{ currency: 'INR', total: 10 }] },
    { vendor_name: 'B', _expenses: [{ currency: 'INR', total: 30 }] },
  ])
  assert.deepEqual(bars.map((row) => row.label), ['B', 'A'])
  assert.deepEqual(workOrdersByVendorBars([
    { vendor_name: 'A', total_work_orders: 1 },
    { vendor_name: 'B', total_work_orders: 4 },
  ]).map((row) => row.label), ['B', 'A'])
})
