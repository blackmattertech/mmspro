import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CHECKLIST_EXTRA_COLUMNS,
  checklistExtraKey,
  checklistExtraValue,
  isChecklistExtraKey,
} from './checklistColumns.js'

test('extra columns are Current Value, After Repair, Findings, Corrective action in order', () => {
  assert.deepEqual(
    CHECKLIST_EXTRA_COLUMNS.map((col) => [col.key, col.label, col.valueType]),
    [
      ['current_value', 'Current Value', 'text'],
      ['after_repair', 'After Repair', 'boolean'],
      ['findings', 'Findings', 'text'],
      ['corrective_action', 'Corrective action', 'text'],
    ],
  )
})

test('checklistExtraKey formats fieldId::column and rejects unknown columns', () => {
  assert.equal(checklistExtraKey('f1', 'findings'), 'f1::findings')
  assert.equal(checklistExtraKey('f1', 'after_repair'), 'f1::after_repair')
  assert.equal(checklistExtraKey('f1', 'response'), null)
  assert.equal(checklistExtraKey('', 'findings'), null)
  assert.equal(checklistExtraKey('f1', ''), null)
})

test('checklistExtraKey does not collide with a plain field id', () => {
  const fieldId = 'abc'
  const extras = CHECKLIST_EXTRA_COLUMNS.map((col) => checklistExtraKey(fieldId, col.key))
  assert.ok(extras.every((key) => key && key !== fieldId))
  assert.equal(new Set(extras).size, extras.length)
})

test('checklistExtraValue reads derived keys and defaults to undefined', () => {
  const values = {
    f1: 'Yes',
    'f1::current_value': '3.2',
    'f1::after_repair': true,
    'f1::findings': 'Leak',
  }
  assert.equal(checklistExtraValue(values, 'f1', 'current_value'), '3.2')
  assert.equal(checklistExtraValue(values, 'f1', 'after_repair'), true)
  assert.equal(checklistExtraValue(values, 'f1', 'findings'), 'Leak')
  assert.equal(checklistExtraValue(values, 'f1', 'corrective_action'), undefined)
  assert.equal(checklistExtraValue(null, 'f1', 'findings'), undefined)
  assert.equal(checklistExtraValue(values, 'f2', 'findings'), undefined)
})

test('isChecklistExtraKey detects only known derived keys', () => {
  assert.equal(isChecklistExtraKey('f1::findings'), true)
  assert.equal(isChecklistExtraKey('f1::after_repair'), true)
  assert.equal(isChecklistExtraKey('f1'), false)
  assert.equal(isChecklistExtraKey('f1::unknown'), false)
  assert.equal(isChecklistExtraKey('::findings'), false)
})

