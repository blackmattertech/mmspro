import test from 'node:test'
import assert from 'node:assert/strict'
import { formFromPlan, technicianIdsFromPlan } from './pmPlanModalForm.js'

test('technicianIdsFromPlan prefers technician_ids from template payloads', () => {
  assert.deepEqual(
    technicianIdsFromPlan({ technician_ids: ['tech-1', 'tech-2'] }),
    ['tech-1', 'tech-2'],
  )
  assert.deepEqual(
    technicianIdsFromPlan({ technicians: [{ id: 'tech-9' }] }),
    ['tech-9'],
  )
  assert.deepEqual(technicianIdsFromPlan({}), [])
})

test('formFromPlan maps template technician_ids into the create form', () => {
  const form = formFromPlan({
    __template: true,
    name: 'Weekly pump check',
    department_id: 'dept-1',
    technician_ids: ['tech-1', 'tech-2'],
    priority: 'high',
    status: 'inactive',
  })
  assert.equal(form.name, 'Weekly pump check')
  assert.deepEqual(form.technician_ids, ['tech-1', 'tech-2'])
  assert.equal(form.priority, 'high')
})
