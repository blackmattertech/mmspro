import test from 'node:test'
import assert from 'node:assert/strict'
import { workCenterSelectOptions } from './workCenterOptions.js'

test('workCenterSelectOptions labels name with optional code and dedupes', () => {
  assert.deepEqual(
    workCenterSelectOptions([
      { name: 'General', code: 'GEN' },
      { name: 'General', code: 'DUP' },
      { name: ' Mech ', code: '' },
      { name: '', code: 'X' },
    ]),
    [
      { value: 'General', label: 'General (GEN)' },
      { value: 'Mech', label: 'Mech' },
    ],
  )
})

test('workCenterSelectOptions keeps current value when missing from masters', () => {
  assert.deepEqual(
    workCenterSelectOptions([{ name: 'Electrical', code: 'EL' }], 'Legacy WC'),
    [
      { value: 'Legacy WC', label: 'Legacy WC' },
      { value: 'Electrical', label: 'Electrical (EL)' },
    ],
  )
})
