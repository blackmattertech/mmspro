/** Pure KPI / chart helpers for Assets & Equipment prebuilt reports. */

import { normalizeCurrencyCode } from '../shared/currencies.js'

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100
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

export function trendByMonth(rows = [], dateFn) {
  const counts = new Map()
  for (const row of rows) {
    const raw = dateFn(row)
    if (!raw) continue
    const month = String(raw).slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    counts.set(month, (counts.get(month) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function sumByMonth(rows = [], dateFn, amountFn) {
  const totals = new Map()
  for (const row of rows) {
    const raw = dateFn(row)
    const amount = amountFn(row)
    if (!raw || amount == null || Number.isNaN(Number(amount))) continue
    const month = String(raw).slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    totals.set(month, (totals.get(month) || 0) + Number(amount))
  }
  return [...totals.entries()]
    .map(([label, count]) => ({ label, count: round2(count) }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function buildAssetRegisterKpis(rows = []) {
  let active = 0
  let inactive = 0
  let withMeter = 0
  let withoutMeter = 0
  for (const row of rows) {
    const isActive = row.is_active !== false && row.is_active !== 'No' && row.is_active !== 'Inactive'
    if (isActive) active += 1
    else inactive += 1
    const meter = row.reading_required === true
      || row.reading_required === 'Yes'
      || row.meter_required === true
      || row.meter_required === 'Yes'
    if (meter) withMeter += 1
    else withoutMeter += 1
  }
  return [
    { key: 'total', label: 'Total Assets', value: rows.length },
    { key: 'active', label: 'Active Assets', value: active },
    { key: 'inactive', label: 'Inactive Assets', value: inactive },
    { key: 'with_meter', label: 'Assets With Meter Tracking', value: withMeter },
    { key: 'without_meter', label: 'Assets Without Meter Tracking', value: withoutMeter },
  ]
}

export function completionTimestamp(row) {
  return row?.closed_at || row?.verified_at || row?.work_end_at || null
}

export function buildAssetHistoryKpis(rows = [], phaseMap = {}) {
  let pm = 0
  let breakdown = 0
  let completed = 0
  let downtime = 0
  let hoursKnown = 0

  for (const row of rows) {
    if (row.is_pm || row.source_type === 'preventive_maintenance' || row._is_pm) pm += 1
    if (row.is_breakdown || row._is_breakdown || row.is_breakdown_flag) {
      breakdown += 1
      const hours = row.breakdown_hours_raw ?? row.breakdown_hours
      if (hours != null && hours !== '' && hours !== '—' && !Number.isNaN(Number(hours))) {
        downtime += Number(hours)
        hoursKnown += 1
      }
    }
    const status = String(row.status || row.wo_status || '')
    const phase = phaseMap[status]
    if (phase === 'done' || phase === 'closed' || ['completed', 'verified', 'closed'].includes(status)) {
      completed += 1
    } else if (completionTimestamp(row)) {
      completed += 1
    }
  }

  return [
    { key: 'total', label: 'Total Work Orders', value: rows.length },
    { key: 'pm', label: 'Preventive Maintenance Work Orders', value: pm },
    { key: 'breakdown', label: 'Breakdown Work Orders', value: breakdown },
    { key: 'completed', label: 'Completed Work Orders', value: completed },
    {
      key: 'downtime_hours',
      label: 'Total Recorded Breakdown Hours',
      value: hoursKnown ? round2(downtime) : null,
      display: hoursKnown ? String(round2(downtime)) : '—',
    },
  ]
}

/**
 * Expense KPIs grouped by currency. Do not sum across currencies.
 * Primary KPI card uses the dominant currency; `by_currency` lists all.
 */
export function buildAssetCostKpis(rows = []) {
  const byCurrency = new Map()
  const assets = new Set()
  const assetTotals = new Map()

  for (const row of rows) {
    const amount = row.expense_raw ?? row.recorded_expense
    if (amount == null || amount === '' || Number.isNaN(Number(amount))) continue
    const currency = normalizeCurrencyCode(row.currency || row.vendor_currency)
    const value = Number(amount)
    if (!byCurrency.has(currency)) byCurrency.set(currency, { total: 0, woCount: 0 })
    const bucket = byCurrency.get(currency)
    bucket.total += value
    bucket.woCount += 1
    const assetKey = row.equipment_id || row.asset_code || row.asset_name || row.equipment
    if (assetKey) {
      assets.add(assetKey)
      const assetCurrencyKey = `${assetKey}::${currency}`
      if (!assetTotals.has(assetCurrencyKey)) {
        assetTotals.set(assetCurrencyKey, {
          label: row.asset_name || row.equipment || row.asset_code || '—',
          currency,
          total: 0,
        })
      }
      assetTotals.get(assetCurrencyKey).total += value
    }
  }

  const currencyRows = [...byCurrency.entries()]
    .map(([currency, stats]) => ({
      currency,
      total: round2(stats.total),
      woCount: stats.woCount,
    }))
    .sort((a, b) => b.total - a.total || a.currency.localeCompare(b.currency))

  const primary = currencyRows[0] || null
  let highest = null
  for (const row of assetTotals.values()) {
    if (!highest || row.total > highest.total) highest = row
  }

  const totalLabel = primary
    ? `Total Recorded Maintenance Expense (${primary.currency})`
    : 'Total Recorded Maintenance Expense'

  return {
    kpis: [
      {
        key: 'total_expense',
        label: totalLabel,
        value: primary ? primary.total : null,
        display: primary ? String(primary.total) : '—',
      },
      { key: 'assets_with_expense', label: 'Assets With Recorded Expense', value: assets.size },
      {
        key: 'wo_with_expense',
        label: 'Work Orders With Recorded Expense',
        value: currencyRows.reduce((sum, row) => sum + row.woCount, 0),
      },
      {
        key: 'highest_asset',
        label: 'Highest Cost Asset',
        value: highest
          ? `${highest.label} (${round2(highest.total)} ${highest.currency})`
          : '—',
      },
    ],
    by_currency: currencyRows,
  }
}

export function expenseByAsset(rows = [], { limit = 10 } = {}) {
  const map = new Map()
  for (const row of rows) {
    const amount = row.expense_raw ?? row.recorded_expense
    if (amount == null || amount === '' || Number.isNaN(Number(amount))) continue
    const currency = normalizeCurrencyCode(row.currency || row.vendor_currency)
    const label = `${row.asset_name || row.equipment || row.asset_code || '—'} (${currency})`
    map.set(label, (map.get(label) || 0) + Number(amount))
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count: round2(count) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

export function expenseByDepartment(rows = [], { limit = 12 } = {}) {
  const map = new Map()
  for (const row of rows) {
    const amount = row.expense_raw ?? row.recorded_expense
    if (amount == null || amount === '' || Number.isNaN(Number(amount))) continue
    const currency = normalizeCurrencyCode(row.currency || row.vendor_currency)
    const label = `${row.department || '—'} (${currency})`
    map.set(label, (map.get(label) || 0) + Number(amount))
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count: round2(count) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}
