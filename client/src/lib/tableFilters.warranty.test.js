import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesWarrantyStatus, WARRANTY_STATUS_OPTIONS } from './tableFilters.js'
import { WARRANTY_TABS } from '../config/warranty.js'

const daysFromToday = (days) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

test('expired and missing end dates both match Out of warranty', () => {
  assert.equal(matchesWarrantyStatus({ warranty_end: daysFromToday(-5) }, 'out_of_warranty'), true)
  assert.equal(matchesWarrantyStatus({ warranty_end: null }, 'out_of_warranty'), true)
  assert.equal(matchesWarrantyStatus({ warranty_end: daysFromToday(90) }, 'out_of_warranty'), false)
})

test('expiring and in-warranty rows are not Out of warranty', () => {
  assert.equal(matchesWarrantyStatus({ warranty_end: daysFromToday(10) }, 'expiring_soon'), true)
  assert.equal(matchesWarrantyStatus({ warranty_end: daysFromToday(10) }, 'out_of_warranty'), false)
  assert.equal(matchesWarrantyStatus({ warranty_end: daysFromToday(90) }, 'in_warranty'), true)
})

test('there is no separate Expired tab or filter option', () => {
  assert.equal(WARRANTY_TABS.some((tab) => tab.id === 'expired'), false)
  assert.equal(WARRANTY_STATUS_OPTIONS.some((option) => option.value === 'expired'), false)
})
