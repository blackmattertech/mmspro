import test from 'node:test'
import assert from 'node:assert/strict'
import { columnHeaderLabel, formatPickerValue, isTechnicalColumnId, readCatalogText } from './pickerFields.js'

const FIELD_ID = 'field:a2dcd66b-42dc-4085-ad78-cebcf920a422'

test('technical column ids are recognized', () => {
  assert.equal(isTechnicalColumnId(FIELD_ID), true)
  assert.equal(isTechnicalColumnId('catalog:abc'), true)
  assert.equal(isTechnicalColumnId('created_at'), false)
  assert.equal(isTechnicalColumnId('Created'), false)
})

test('catalog columns use their name, never the field id', () => {
  const defs = [
    { id: 'created_at', label: 'Created' },
    { id: FIELD_ID, label: 'Plant section', fieldName: 'Plant section' },
  ]
  assert.equal(columnHeaderLabel(defs, FIELD_ID), 'Plant section')
  assert.equal(columnHeaderLabel(defs, 'created_at'), 'Created')
  assert.equal(columnHeaderLabel([{ id: 'name', label: 'Name' }], FIELD_ID).includes('field:'), false)
  assert.equal(columnHeaderLabel([], FIELD_ID), 'Custom field')
})

test('a stored field id is not used as the visible label', () => {
  const defs = [{ id: FIELD_ID, label: FIELD_ID, fieldName: 'Line' }]
  assert.equal(columnHeaderLabel(defs, FIELD_ID), 'Line')
  assert.equal(columnHeaderLabel(defs, FIELD_ID, FIELD_ID), 'Line')
  assert.equal(columnHeaderLabel([], 'name', 'Name'), 'Name')
})

test('readCatalogText and formatPickerValue strip rich-text HTML tags', () => {
  const row = {
    field_values: { 'a2dcd66b-42dc-4085-ad78-cebcf920a422': '<p>Pump <strong>seal</strong> note</p>' },
    notes: '<p>Check &amp; verify</p>',
  }
  assert.equal(readCatalogText(row, { id: FIELD_ID }), 'Pump seal note')
  assert.equal(formatPickerValue(row, { id: FIELD_ID }), 'Pump seal note')
  assert.equal(formatPickerValue(row, { id: 'notes' }), 'Check & verify')
})
