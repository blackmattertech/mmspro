import test from 'node:test'
import assert from 'node:assert/strict'
import { isColumnFilterActive, matchesColumnFilter } from './columnFilter.js'

test('plain text still means contains', () => {
  assert.equal(matchesColumnFilter('Split Air Conditioner', 'air'), true)
  assert.equal(matchesColumnFilter('Split Air Conditioner', 'pump'), false)
  assert.equal(isColumnFilterActive('  '), false)
})

test('number operators compare the value, not the formatted text', () => {
  assert.equal(matchesColumnFilter(12, { op: 'lt', value: '20' }, 'number'), true)
  assert.equal(matchesColumnFilter(12, { op: 'gt', value: '20' }, 'number'), false)
  assert.equal(matchesColumnFilter(12, { op: 'gte', value: '12' }, 'number'), true)
  assert.equal(matchesColumnFilter(12, { op: 'lte', value: '11' }, 'number'), false)
  assert.equal(matchesColumnFilter(12, { op: 'eq', value: '12' }, 'number'), true)
  assert.equal(matchesColumnFilter(12, { op: 'neq', value: '12' }, 'number'), false)
  assert.equal(matchesColumnFilter('1,250', { op: 'gt', value: '1000' }, 'number'), true)
  assert.equal(matchesColumnFilter(8, { op: 'between', value: '10', valueTo: '5' }, 'number'), true)
  assert.equal(matchesColumnFilter(4, { op: 'between', value: '5', valueTo: '10' }, 'number'), false)
})

test('empty treats N/A and blanks as empty', () => {
  assert.equal(matchesColumnFilter(null, { op: 'empty' }, 'number'), true)
  assert.equal(matchesColumnFilter('N/A', { op: 'empty' }, 'number'), true)
  assert.equal(matchesColumnFilter(0, { op: 'empty' }, 'number'), false)
  assert.equal(matchesColumnFilter(0, { op: 'not_empty' }, 'number'), true)
  assert.equal(matchesColumnFilter('—', { op: 'empty' }, 'text'), true)
  assert.equal(matchesColumnFilter('Plant A', { op: 'not_empty' }, 'text'), true)
  assert.equal(isColumnFilterActive({ op: 'empty' }), true)
  assert.equal(isColumnFilterActive({ op: 'between', value: '1' }), false)
})

test('text operators', () => {
  assert.equal(matchesColumnFilter('Mechanical', { op: 'starts', value: 'mech' }, 'text'), true)
  assert.equal(matchesColumnFilter('Mechanical', { op: 'ends', value: 'cal' }, 'text'), true)
  assert.equal(matchesColumnFilter('Mechanical', { op: 'eq', value: 'mechanical' }, 'text'), true)
  assert.equal(matchesColumnFilter('Mechanical', { op: 'not_contains', value: 'plant' }, 'text'), true)
})
