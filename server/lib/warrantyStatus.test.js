import test from 'node:test'
import assert from 'node:assert/strict'
import { warrantyStatusKey } from './warrantyService.js'

const now = new Date(2026, 10, 29, 10, 0, 0)

test('a warranty with no end date is out of warranty', () => {
  assert.equal(warrantyStatusKey({ warranty_end: null }, now), 'out_of_warranty')
})

test('an expired warranty is out of warranty, not a separate status', () => {
  assert.equal(warrantyStatusKey({ warranty_end: '2026-11-28' }, now), 'out_of_warranty')
  assert.equal(warrantyStatusKey({ warranty_end: '2020-01-01' }, now), 'out_of_warranty')
})

test('a warranty ending today or within 30 days is expiring soon', () => {
  assert.equal(warrantyStatusKey({ warranty_end: '2026-11-29' }, now), 'expiring_soon')
  assert.equal(warrantyStatusKey({ warranty_end: '2026-12-29' }, now), 'expiring_soon')
})

test('a warranty ending later is in warranty', () => {
  assert.equal(warrantyStatusKey({ warranty_end: '2027-06-01' }, now), 'in_warranty')
})
