import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAssetCostKpis,
  buildAssetHistoryKpis,
  buildAssetRegisterKpis,
  expenseByAsset,
} from './assetPrebuiltReportMetrics.js'

test('asset register KPIs count active/inactive and meter tracking', () => {
  const kpis = buildAssetRegisterKpis([
    { is_active: 'Yes', reading_required: 'Yes' },
    { is_active: 'Yes', reading_required: 'No' },
    { is_active: 'No', reading_required: 'Yes' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 3)
  assert.equal(byKey.active, 2)
  assert.equal(byKey.inactive, 1)
  assert.equal(byKey.with_meter, 2)
  assert.equal(byKey.without_meter, 1)
})

test('asset history KPIs do not invent MTBF and leave missing hours as —', () => {
  const kpis = buildAssetHistoryKpis([
    { source_type: 'preventive_maintenance', _is_pm: true, status: 'closed', closed_at: '2026-12-01' },
    { _is_breakdown: true, breakdown_hours_raw: 4, status: 'in_progress' },
    { _is_breakdown: true, breakdown_hours_raw: null, status: 'assigned' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total, 3)
  assert.equal(byKey.pm, 1)
  assert.equal(byKey.breakdown, 2)
  assert.equal(byKey.completed, 1)
  assert.equal(byKey.downtime_hours, 4)
})

test('asset cost KPIs do not sum across currencies', () => {
  const { kpis, by_currency: byCurrency } = buildAssetCostKpis([
    { expense_raw: 100, currency: 'INR', equipment_id: 'a1', asset_name: 'Pump' },
    { expense_raw: 50, currency: 'INR', equipment_id: 'a1', asset_name: 'Pump' },
    { expense_raw: 20, currency: 'USD', equipment_id: 'a2', asset_name: 'Motor' },
    { expense_raw: null, currency: 'INR', equipment_id: 'a3', asset_name: 'Fan' },
  ])
  const byKey = Object.fromEntries(kpis.map((row) => [row.key, row.value]))
  assert.equal(byKey.total_expense, 150)
  assert.equal(byKey.assets_with_expense, 2)
  assert.equal(byKey.wo_with_expense, 3)
  assert.match(String(byKey.highest_asset), /Pump/)
  assert.equal(byCurrency.length, 2)
  assert.deepEqual(
    expenseByAsset([
      { expense_raw: 100, currency: 'INR', asset_name: 'Pump' },
      { expense_raw: 20, currency: 'USD', asset_name: 'Motor' },
    ]).map((row) => row.label),
    ['Pump (INR)', 'Motor (USD)'],
  )
})
