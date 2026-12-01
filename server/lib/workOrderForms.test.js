import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COMPLETION_FALLBACK_FIELDS,
  completionRequiredFromLayout,
} from './workOrderForms.js'

test('completionRequiredFromLayout uses WR fallback only when layout has no fields', () => {
  assert.deepEqual(completionRequiredFromLayout(null), COMPLETION_FALLBACK_FIELDS)
  assert.deepEqual(completionRequiredFromLayout({ fields: [] }), COMPLETION_FALLBACK_FIELDS)
})

test('PM from_pm layout does not invent hidden WR completion docs', () => {
  const layout = {
    fields: [
      { id: 'system:checklist_execution', sectionId: 'wo_pm_checklist', required: false },
      { id: 'system:material_consumed', sectionId: 'wo_pm_close', label: 'Material consumed', required: false },
      { id: 'system:dos_and_donts', sectionId: 'wo_pm_close', required: false },
      { id: 'system:verification_remarks', sectionId: 'wo_closeout', required: false },
    ],
  }
  assert.deepEqual(completionRequiredFromLayout(layout), [])
})

test('required completion keys on layout are still enforced', () => {
  const layout = {
    fields: [
      { id: 'system:job_description', required: true, label: 'Detailed job description' },
      { id: 'system:material_consumed', required: true, label: 'Material consumed' },
      { id: 'system:root_cause', required: false },
    ],
  }
  assert.deepEqual(completionRequiredFromLayout(layout), [
    ['job_description', 'Detailed job description'],
    ['material_consumed', 'Material consumed'],
  ])
})

test('work_stamps still require start and end even when not marked required', () => {
  const layout = {
    fields: [
      { id: 'system:work_stamps', required: false, label: 'Work stamps' },
    ],
  }
  assert.deepEqual(completionRequiredFromLayout(layout), [
    ['work_start_at', 'Work start time'],
    ['work_end_at', 'Work end time'],
  ])
})
