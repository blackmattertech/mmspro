import test from 'node:test'
import assert from 'node:assert/strict'
import { assertCloneChanged, PM_PLAN_CLONE_COMPARE_KEYS, PM_PLAN_CLONE_UNIQUE_KEYS } from './recordClone.js'
import { resolvePmPlanBoundFields, seedPmPlanLayoutValues } from './pmPlanFormValues.js'

const CUSTOM_NAME_LAYOUT = {
  fields: [
    { id: 'field:plan-name', label: 'Name', sectionId: 's1' },
    { id: 'system:department_id', label: 'Department', sectionId: 's1' },
    { id: 'system:asset_picker', label: 'Asset', sectionId: 's1' },
  ],
}

const plan = {
  clone_of_id: 'plan-1',
  name: 'Weekly pump check',
  department_id: 'dept-1',
  equipment_id: 'eq-1',
  technician_ids: ['tech-1'],
  work_center: 'General',
  priority: 'medium',
  status: 'inactive',
}

test('PM duplicate uses the custom Name field and accepts a rename by itself', () => {
  const seeded = seedPmPlanLayoutValues({
    hasLayout: true,
    layout: CUSTOM_NAME_LAYOUT,
    layoutValues: {},
    plan,
  })
  assert.deepEqual(seeded, { 'field:plan-name': 'Weekly pump check' })

  const unchanged = resolvePmPlanBoundFields({
    hasLayout: true,
    layout: CUSTOM_NAME_LAYOUT,
    layoutValues: { 'field:plan-name': 'Weekly pump check' },
    form: plan,
  })
  assert.equal(unchanged.name, 'Weekly pump check')
  assert.equal(unchanged.department_id, 'dept-1')
  assert.equal(unchanged.equipment_id, 'eq-1')
  const blocked = assertCloneChanged({
    source: plan,
    next: { ...plan, name: unchanged.name },
    uniqueKeys: PM_PLAN_CLONE_UNIQUE_KEYS,
    compareKeys: PM_PLAN_CLONE_COMPARE_KEYS,
  })
  assert.equal(blocked.ok, false)

  const edited = resolvePmPlanBoundFields({
    hasLayout: true,
    layout: CUSTOM_NAME_LAYOUT,
    layoutValues: { 'field:plan-name': 'Weekly pump check B' },
    form: plan,
  })
  assert.equal(edited.name, 'Weekly pump check B')
  const saved = { ...plan, name: edited.name }
  assert.equal(saved.name, 'Weekly pump check B')
  const allowed = assertCloneChanged({
    source: plan,
    next: saved,
    uniqueKeys: PM_PLAN_CLONE_UNIQUE_KEYS,
    compareKeys: PM_PLAN_CLONE_COMPARE_KEYS,
  })
  assert.equal(allowed.ok, true)
})

test('PM system fields keep the form state when the layout still binds them', () => {
  const resolved = resolvePmPlanBoundFields({
    hasLayout: true,
    layout: {
      fields: [
        { id: 'system:name', label: 'Name' },
        { id: 'system:department_id', label: 'Department' },
      ],
    },
    layoutValues: { 'system:name': 'Ignored layout name' },
    form: { name: 'Typed in the form', department_id: 'dept-9' },
  })
  assert.equal(resolved.name, 'Typed in the form')
  assert.equal(resolved.department_id, 'dept-9')
})
