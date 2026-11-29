import test from 'node:test'
import assert from 'node:assert/strict'
import { equipmentMatchesAssetPath } from './reliabilityService.js'

test('an empty hierarchy path matches every asset', () => {
  const stored = { area: 'DG Yard', name: 'Canteen' }
  assert.equal(equipmentMatchesAssetPath(stored, null), true)
  assert.equal(equipmentMatchesAssetPath(stored, {}), true)
  assert.equal(equipmentMatchesAssetPath(stored, { area: '  ' }), true)
  assert.equal(equipmentMatchesAssetPath(undefined, null), true)
})

test('a row matches only when every selected level equals its stored value', () => {
  const stored = { area: 'DG Yard', board: 'SSB-10' }
  assert.equal(equipmentMatchesAssetPath(stored, { area: 'dg yard' }), true)
  assert.equal(equipmentMatchesAssetPath(stored, { area: 'DG Yard', board: 'SSB-10' }), true)
  assert.equal(equipmentMatchesAssetPath(stored, { area: 'DG Yard', board: 'MCC-2' }), false)
  assert.equal(equipmentMatchesAssetPath({}, { area: 'DG Yard' }), false)
  assert.equal(
    equipmentMatchesAssetPath(stored, JSON.stringify({ area: 'DG Yard' })),
    true,
  )
})
