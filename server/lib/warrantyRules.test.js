import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeWarrantyItems } from './warrantyItemNormalize.js'
import { assertWarrantyItemRules, findReferenceViolation } from './warrantyRules.js'

const line = (overrides = {}) => ({
  product_name: 'Compressor',
  serial_number: 'SN-1',
  responsible_employee_id: 'emp-a',
  ...overrides,
})

const normalize = (items) => normalizeWarrantyItems(items)

test('accepts a line that has a serial number', () => {
  assert.doesNotThrow(() => assertWarrantyItemRules(normalize([line()])))
})

test('rejects a blank or whitespace serial number', () => {
  for (const serial_number of ['', '   ', undefined]) {
    assert.throws(
      () => assertWarrantyItemRules(normalize([line({ serial_number })])),
      (err) => err.status === 400 && /Serial number is required/.test(err.message),
    )
  }
})

test('names the failing item when several are saved together', () => {
  assert.throws(
    () => assertWarrantyItemRules(normalize([line(), line({ serial_number: '' })])),
    /Item 2: Serial number is required/,
  )
})

test('warranty start can be the invoice date or later, never earlier', () => {
  const invoice = { invoice_date: '2026-01-16' }
  assert.doesNotThrow(() => assertWarrantyItemRules(
    normalize([line({ ...invoice, warranty_start: '2026-01-16' })]),
  ))
  assert.doesNotThrow(() => assertWarrantyItemRules(
    normalize([line({ ...invoice, warranty_start: '2026-02-01' })]),
  ))
  assert.throws(
    () => assertWarrantyItemRules(normalize([line({ ...invoice, warranty_start: '2026-01-15' })])),
    (err) => err.status === 400 && /before the invoice date/.test(err.message),
  )
})

test('warranty start is not compared when either date is missing', () => {
  assert.doesNotThrow(() => assertWarrantyItemRules(
    normalize([line({ warranty_start: '2026-01-01' })]),
  ))
  assert.doesNotThrow(() => assertWarrantyItemRules(
    normalize([line({ invoice_date: '2026-01-16' })]),
  ))
})

test('rejects a line without a responsible person', () => {
  assert.throws(
    () => assertWarrantyItemRules(normalize([line({ responsible_employee_id: '' })])),
    (err) => err.status === 400 && /Responsible person is required/.test(err.message),
  )
})

const refs = (overrides = {}) => ({
  scopedDepartmentId: 'dept-a',
  equipmentDepartments: new Map([['eq-a', 'dept-a'], ['eq-b', 'dept-b']]),
  employeeDepartments: new Map([['emp-a', 'dept-a'], ['emp-b', 'dept-b']]),
  ...overrides,
})

test('reference rule allows own-department people and assets', () => {
  assert.equal(findReferenceViolation(normalize([line({ equipment_id: 'eq-a' })]), refs()), null)
})

test('reference rule does not limit admins by department but still needs a real person', () => {
  const adminRefs = refs({ scopedDepartmentId: null })
  assert.equal(findReferenceViolation(
    normalize([line({ responsible_employee_id: 'emp-b', equipment_id: 'eq-b' })]),
    adminRefs,
  ), null)
  assert.match(findReferenceViolation(
    normalize([line({ responsible_employee_id: 'emp-x' })]),
    adminRefs,
  ), /Responsible person was not found/)
})

test('reference rule rejects a person from another department', () => {
  assert.match(findReferenceViolation(
    normalize([line({ responsible_employee_id: 'emp-b' })]),
    refs(),
  ), /responsible person must be from your department/)
})

test('reference rule rejects assets from another department or unknown assets', () => {
  assert.match(findReferenceViolation(
    normalize([line({ equipment_id: 'eq-b' })]),
    refs(),
  ), /your own department/)
  assert.match(findReferenceViolation(
    normalize([line({ equipment_id: 'eq-x' })]),
    refs(),
  ), /your own department/)
})

test('reference rule keeps people and assets already stored on the record', () => {
  assert.equal(findReferenceViolation(
    normalize([line({ responsible_employee_id: 'emp-b', equipment_id: 'eq-b' })]),
    refs({
      keepEmployeeIds: new Set(['emp-b']),
      keepEquipmentIds: new Set(['eq-b']),
    }),
  ), null)
})

test('reference rule ignores lines without a linked asset', () => {
  assert.equal(findReferenceViolation(normalize([line()]), refs({ equipmentDepartments: new Map() })), null)
})
