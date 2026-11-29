import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveManualWorkOrderLayoutFields,
  seedManualWorkOrderLayoutValues,
} from './manualWorkOrderLayoutValues.js'
import {
  checkCloneChanged,
  toManualWorkOrderCloneComparable,
  MANUAL_WO_CLONE_COMPARE_KEYS,
  MANUAL_WO_CLONE_UNIQUE_KEYS,
} from './workRecordClone.js'
import { CLONE_SHORT_DESCRIPTION_MESSAGE } from './recordClone.js'

const CATALOG_LAYOUT = {
  fields: [
    { id: 'catalog:cat-short', label: 'Short Description', sectionId: 's1' },
    { id: 'field:problem', label: 'Detailed Description', sectionId: 's1' },
    { id: 'field:priority', label: 'Job Priority', sectionId: 's1' },
  ],
}

const source = {
  id: 'wo-1',
  short_description: 'Pump leak',
  problem_description: 'Seal is leaking',
  priority: 'high',
  equipment_id: 'eq-1',
}

test('manual work order duplicate reads a catalog short description and accepts that edit alone', () => {
  const seeded = seedManualWorkOrderLayoutValues({
    layout: CATALOG_LAYOUT,
    layoutValues: {},
    record: source,
  })
  assert.equal(seeded['cat-short'], 'Pump leak')

  const unchanged = resolveManualWorkOrderLayoutFields({
    layout: CATALOG_LAYOUT,
    layoutValues: { 'cat-short': 'Pump leak', 'field:problem': 'Seal is leaking', 'field:priority': 'High' },
    record: source,
  })
  assert.equal(unchanged.shortDescription, 'Pump leak')
  const blocked = checkCloneChanged({
    source,
    next: {
      shortDescription: unchanged.shortDescription,
      problemDescription: unchanged.problemDescription,
      priority: unchanged.priority,
      equipmentId: source.equipment_id,
    },
    toComparable: toManualWorkOrderCloneComparable,
    uniqueKeys: MANUAL_WO_CLONE_UNIQUE_KEYS,
    compareKeys: MANUAL_WO_CLONE_COMPARE_KEYS,
  })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.message, CLONE_SHORT_DESCRIPTION_MESSAGE)

  const edited = resolveManualWorkOrderLayoutFields({
    layout: CATALOG_LAYOUT,
    layoutValues: {
      'cat-short': 'Pump leak - replaced seal',
      'field:problem': 'Seal is leaking',
      'field:priority': 'High',
    },
    record: source,
  })
  assert.equal(edited.shortDescription, 'Pump leak - replaced seal')
  assert.equal(edited.priority, 'high')
  const allowed = checkCloneChanged({
    source,
    next: {
      shortDescription: edited.shortDescription,
      problemDescription: edited.problemDescription,
      priority: edited.priority,
      equipmentId: source.equipment_id,
    },
    toComparable: toManualWorkOrderCloneComparable,
    uniqueKeys: MANUAL_WO_CLONE_UNIQUE_KEYS,
    compareKeys: MANUAL_WO_CLONE_COMPARE_KEYS,
  })
  assert.equal(allowed.ok, true)
})

test('an emptied detailed description does not come back from the source column', () => {
  const cleared = resolveManualWorkOrderLayoutFields({
    layout: CATALOG_LAYOUT,
    layoutValues: { 'cat-short': 'Pump leak', 'field:problem': '' },
    record: source,
  })
  assert.notEqual(cleared.problemDescription, 'Seal is leaking')
  assert.equal(cleared.problemDescription, 'Pump leak')
})
