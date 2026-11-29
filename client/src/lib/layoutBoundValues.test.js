import test from 'node:test'
import assert from 'node:assert/strict'
import {
  layoutUsesNativeField,
  readLayoutBoundValue,
  seedLayoutBoundValues,
} from './layoutBoundValues.js'

const layout = {
  fields: [
    { id: 'system:name', label: 'Name', sectionId: 's1' },
    { id: 'field:custom-name', label: 'Plan name', sectionId: 's1' },
    { id: 'catalog:cat-1', label: 'Short Description', sectionId: 's1' },
  ],
}

test('native fields keep React state and custom fields keep an explicit empty value', () => {
  assert.equal(layoutUsesNativeField(layout, 'name'), true)
  assert.equal(layoutUsesNativeField({ fields: [{ id: 'field:custom-name', label: 'Plan name' }] }, 'name'), false)

  assert.equal(readLayoutBoundValue({
    hasLayout: true,
    layout,
    layoutValues: { 'field:custom-name': 'Edited' },
    key: 'name',
    hints: ['name', 'planname'],
    stateValue: 'Original',
  }), 'Original')

  const customLayout = { fields: [{ id: 'field:custom-name', label: 'Plan name' }] }
  assert.equal(readLayoutBoundValue({
    hasLayout: true,
    layout: customLayout,
    layoutValues: { 'field:custom-name': '' },
    key: 'name',
    hints: ['planname'],
    stateValue: 'Original',
  }), '')
})

test('catalog values are read from the bare catalog id and missing keys fall back to the record', () => {
  assert.equal(readLayoutBoundValue({
    hasLayout: true,
    layout,
    layoutValues: { 'cat-1': 'Edited short' },
    key: 'short_description',
    hints: ['shortdescription'],
    stateValue: 'Original short',
    native: false,
  }), 'Edited short')

  assert.equal(readLayoutBoundValue({
    hasLayout: true,
    layout,
    layoutValues: {},
    key: 'short_description',
    hints: ['shortdescription'],
    stateValue: 'Original short',
    native: false,
  }), 'Original short')
})

test('seed fills missing custom keys and does not overwrite stored layout values', () => {
  const customLayout = { fields: [{ id: 'catalog:cat-1', label: 'Short Description' }] }
  const patch = seedLayoutBoundValues({
    hasLayout: true,
    layout: customLayout,
    layoutValues: {},
    entries: [{
      key: 'short_description',
      hints: ['shortdescription'],
      recordValue: 'From the record',
      native: false,
    }],
  })
  assert.deepEqual(patch, { 'cat-1': 'From the record' })

  const kept = seedLayoutBoundValues({
    hasLayout: true,
    layout: customLayout,
    layoutValues: { 'cat-1': 'Already stored' },
    entries: [{
      key: 'short_description',
      hints: ['shortdescription'],
      recordValue: 'From the record',
      native: false,
    }],
  })
  assert.deepEqual(kept, {})
})
