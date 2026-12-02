/** Pure KPI / chart helpers for Vendor prebuilt reports. */

import { normalizeCurrencyCode } from '../shared/currencies.js'
import {
  isBacklogPhase,
  phaseForStatus,
} from './woPrebuiltReportMetrics.js'

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100
}

export function isCancelledWoStatus(status) {
  return String(status || '').toLowerCase() === 'cancelled'
}

export function classifyVendorWoBucket(row, phaseMap = {}) {
  if (isCancelledWoStatus(row?.status)) return 'cancelled'
  const phase = phaseForStatus(row?.status, phaseMap)
  if (phase === 'done' || phase === 'closed') return 'completed'
  if (isBacklogPhase(phase)) return 'open'
  return 'open'
}

/**
 * Aggregate work orders for one vendor. Expenses stay per-currency.
 */
export function tallyVendorActivity(workOrders = [], phaseMap = {}) {
  let open = 0
  let completed = 0
  let latestCreatedAt = null
  const expenseByCurrency = new Map()

  for (const row of workOrders) {
    const bucket = classifyVendorWoBucket(row, phaseMap)
    if (bucket === 'open') open += 1
    else if (bucket === 'completed') completed += 1

    const created = row.created_at || null
    if (created && (!latestCreatedAt || String(created) > String(latestCreatedAt))) {
      latestCreatedAt = created
    }

    const amount = row.vendor_expense
    if (amount == null || amount === '' || Number.isNaN(Number(amount))) continue
    const currency = normalizeCurrencyCode(row.vendor_currency || row.currency)
    expenseByCurrency.set(currency, (expenseByCurrency.get(currency) || 0) + Number(amount))
  }

  const expenses = [...expenseByCurrency.entries()]
    .map(([currency, total]) => ({ currency, total: round2(total) }))
    .sort((a, b) => b.total - a.total || a.currency.localeCompare(b.currency))

  return {
    total_work_orders: workOrders.length,
    open_work_orders: open,
    completed_work_orders: completed,
    expenses,
    recorded_expense_display: expenses.length
      ? expenses.map((row) => `${row.total} ${row.currency}`).join(' / ')
      : '—',
    primary_currency: expenses[0]?.currency || '',
    primary_expense: expenses.length === 1 ? expenses[0].total : null,
    last_work_order_at: latestCreatedAt,
  }
}

export function buildVendorActivityKpis(vendorRows = [], uniqueWoCount = 0) {
  let active = 0
  let withWo = 0
  const expenseByCurrency = new Map()

  for (const row of vendorRows) {
    const isActive = row._is_active != null
      ? Boolean(row._is_active)
      : row.vendor_status !== 'Inactive' && row.is_active !== false
    if (isActive) active += 1
    if ((Number(row.total_work_orders) || 0) > 0) withWo += 1

    const expenses = Array.isArray(row._expenses) ? row._expenses : []
    for (const item of expenses) {
      if (!item?.currency || item.total == null) continue
      expenseByCurrency.set(
        item.currency,
        (expenseByCurrency.get(item.currency) || 0) + Number(item.total),
      )
    }
  }

  const currencyRows = [...expenseByCurrency.entries()]
    .map(([currency, total]) => ({ currency, total: round2(total) }))
    .sort((a, b) => b.total - a.total || a.currency.localeCompare(b.currency))

  const primary = currencyRows[0] || null
  const expenseKpi = currencyRows.length <= 1
    ? {
      key: 'recorded_expense',
      label: primary ? `Recorded Vendor Expenses (${primary.currency})` : 'Recorded Vendor Expenses',
      value: primary ? primary.total : 0,
      display: primary ? String(primary.total) : '0',
    }
    : {
      key: 'recorded_expense',
      label: 'Recorded Vendor Expenses',
      value: currencyRows.map((row) => `${row.total} ${row.currency}`).join(' / '),
      display: currencyRows.map((row) => `${row.total} ${row.currency}`).join(' / '),
    }

  return {
    kpis: [
      { key: 'total_vendors', label: 'Total Vendors', value: vendorRows.length },
      { key: 'active_vendors', label: 'Active Vendors', value: active },
      { key: 'vendors_with_wo', label: 'Vendors with Work Orders', value: withWo },
      { key: 'total_vendor_wo', label: 'Total Vendor Work Orders', value: uniqueWoCount },
      expenseKpi,
    ],
    by_currency: currencyRows,
  }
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

export function workOrdersByVendorBars(vendorRows = [], { limit = 12 } = {}) {
  return [...vendorRows]
    .map((row) => ({
      label: row.vendor_name || row.name || '—',
      count: Number(row.total_work_orders) || 0,
    }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

export function expenseBarsByVendor(vendorRows = [], { limit = 12 } = {}) {
  // Only when a single currency is present across the filtered set.
  const currencies = new Set()
  for (const row of vendorRows) {
    for (const item of row._expenses || []) {
      if (item?.currency) currencies.add(item.currency)
    }
  }
  if (currencies.size !== 1) return []
  const currency = [...currencies][0]
  return [...vendorRows]
    .map((row) => {
      const match = (row._expenses || []).find((item) => item.currency === currency)
      return {
        label: row.vendor_name || row.name || '—',
        count: match ? Number(match.total) || 0 : 0,
      }
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}
