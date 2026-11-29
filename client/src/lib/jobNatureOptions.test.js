import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleMultiValue } from './multiSelect.js'
import { jobNatureCatalogOptions, jobNatureFieldOptions, jobNatureSelectOptions } from './jobNatureOptions.js'

test('multi select toggles a value and ignores blanks', () => {
  assert.deepEqual(toggleMultiValue(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(toggleMultiValue(['a', 'b'], 'a'), ['b'])
  assert.deepEqual(toggleMultiValue(['a'], ''), ['a'])
  assert.deepEqual(toggleMultiValue(null, 'a'), ['a'])
})

test('job nature dropdown keeps every configured option, with the current value included', () => {
  const options = jobNatureSelectOptions({
    layoutOptions: [
      { value: 'Breakdown', label: 'Breakdown' },
      { value: 'Preventive', label: 'Preventive' },
      { value: 'Corrective', label: 'Corrective' },
    ],
    detailOptions: [{ value: 'Breakdown', label: 'Breakdown' }],
    current: 'Breakdown',
  })
  assert.deepEqual(options.map((row) => row.value), ['Breakdown', 'Preventive', 'Corrective'])
})

test('job nature dropdown still shows the saved value when the lists are empty', () => {
  assert.deepEqual(jobNatureSelectOptions({ current: 'Breakdown' }), [
    { value: 'Breakdown', label: 'Breakdown' },
  ])
})

test('catalog job natures are included with the layout options', () => {
  const options = jobNatureSelectOptions({
    detailOptions: [{ value: 'Breakdown', label: 'Breakdown' }],
    catalogOptions: jobNatureCatalogOptions([
      { name: 'Job Nature', dropdown_options: ['Breakdown', 'Preventive', 'Corrective'] },
      { name: 'Priority', dropdown_options: ['High'] },
    ]),
    current: 'Breakdown',
  })
  assert.deepEqual(options.map((row) => row.value), ['Breakdown', 'Preventive', 'Corrective'])
})

test('job nature field options come from the work request layout field', () => {
  const options = jobNatureFieldOptions({
    fields: [
      { id: 'system:priority', label: 'Priority', options: [{ value: 'high', label: 'High' }] },
      { id: 'system:job_nature', options: [{ value: 'Routine', label: 'Routine' }] },
    ],
  })
  assert.equal(options[0].value, 'Routine')
  assert.deepEqual(jobNatureFieldOptions(null), [])
})

test('a custom Job Nature dropdown on the work request form supplies every option', () => {
  const options = jobNatureSelectOptions({
    layoutOptions: jobNatureFieldOptions({
      fields: [
        {
          id: 'field:8cd1f336-0dce-42eb-b9b2-2a77803ea2d1',
          label: 'Job Nature',
          fieldType: 'dropdown',
          options: [
            { value: 'Breakdown', label: 'Breakdown' },
            { value: 'Repair', label: 'Repair' },
            { value: 'Service', label: 'Service' },
            { value: 'Inspection', label: 'Inspection' },
            { value: 'Calibration', label: 'Calibration' },
          ],
        },
      ],
    }),
    detailOptions: [{ value: 'Breakdown', label: 'Breakdown' }],
    current: 'Breakdown',
  })
  assert.deepEqual(options.map((row) => row.value), [
    'Breakdown', 'Repair', 'Service', 'Inspection', 'Calibration',
  ])
})
