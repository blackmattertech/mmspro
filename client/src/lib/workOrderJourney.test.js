import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWorkOrderJourneySteps } from './workOrderJourney.js'

const requestLayout = {
  sections: [
    { id: 'wr_request', label: 'Request information', order: 0 },
    { id: 'wr_asset', label: 'Asset', order: 1 },
    { id: 'wr_empty', label: 'Empty', order: 2 },
  ],
  fields: [
    { id: 'system:request_type', sectionId: 'wr_request' },
    { id: 'system:asset_picker', sectionId: 'wr_asset' },
  ],
  groups: [],
}

const processLayout = {
  sections: [
    { id: 'system:wo_assign', label: 'Assignment', order: 0, stage: 'assignment' },
    { id: 'system:wo_permit', label: 'Permit details', order: 1, stage: 'execution' },
    { id: 'system:wo_breakdown', label: 'Breakdown only', order: 2, stage: 'execution' },
    { id: 'system:wo_execution', label: 'Work execution', order: 3, stage: 'execution' },
    { id: 'system:wo_closeout', label: 'Supervisor verification', order: 4, stage: 'closeout' },
  ],
  fields: [
    { id: 'system:assignee_ids', sectionId: 'system:wo_assign' },
    { id: 'system:permit_details', sectionId: 'system:wo_permit' },
    { id: 'system:breakdown_times', sectionId: 'system:wo_breakdown' },
    { id: 'system:work_stamps', sectionId: 'system:wo_execution' },
    { id: 'system:verification_remarks', sectionId: 'system:wo_closeout' },
  ],
  groups: [],
}

test('journey walks request sections, then assignment, then execution sections', () => {
  const steps = buildWorkOrderJourneySteps({
    requestLayout,
    processLayout,
    status: 'in_progress',
    isBreakdown: false,
    showAssignment: true,
    extraSections: [{ id: 'legacy-1', name: 'Site notes' }],
  })

  assert.deepEqual(steps.map((step) => step.label), [
    'Request information',
    'Asset',
    'Assignment',
    'Permit details',
    'Work execution',
    'Site notes',
  ])
  assert.equal(steps[0].kind, 'request')
  assert.equal(steps[2].kind, 'assignment')
  assert.equal(steps[3].kind, 'process')
  assert.equal(steps[3].sectionId, 'system:wo_permit')
  assert.equal(steps[5].kind, 'extra')
})

test('journey keeps closeout and breakdown sections only when they apply', () => {
  const openSteps = buildWorkOrderJourneySteps({
    processLayout,
    status: 'in_progress',
    isBreakdown: false,
  })
  assert.deepEqual(openSteps.map((step) => step.sectionId), [
    'system:wo_permit',
    'system:wo_execution',
  ])

  const closedSteps = buildWorkOrderJourneySteps({
    processLayout,
    status: 'completed',
    isBreakdown: true,
  })
  assert.deepEqual(closedSteps.map((step) => step.label), [
    'Permit details',
    'Breakdown only',
    'Work execution',
    'Supervisor verification',
  ])
})

test('journey skips empty request sections and assignment when it is not shown', () => {
  const steps = buildWorkOrderJourneySteps({
    requestLayout,
    processLayout: { sections: [], fields: [], groups: [] },
    status: 'in_progress',
    showAssignment: false,
    extraSections: [{ id: '', name: 'Blank' }, null],
  })
  assert.deepEqual(steps.map((step) => step.key), [
    'request:wr_request',
    'request:wr_asset',
  ])
})
