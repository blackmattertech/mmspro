import test from 'node:test'
import assert from 'node:assert/strict'
import {
  layoutUsesNativeWrField,
  resolveWorkRequestFormValues,
  seedWorkRequestLayoutValues,
} from './workRequestFormValues.js'
import {
  checkCloneChanged,
  toWorkRequestCloneComparable,
  WORK_REQUEST_CLONE_COMPARE_KEYS,
  WORK_REQUEST_CLONE_UNIQUE_KEYS,
} from './workRecordClone.js'
import { CLONE_SHORT_DESCRIPTION_MESSAGE } from './recordClone.js'

const CUSTOM_FIELD_LAYOUT = {
  v: 1,
  sections: [
    { id: 'system:wr_request', label: 'Request information', order: 0 },
    { id: 'custom:asset', label: 'Asset Information', order: 1 },
    { id: 'custom:maint', label: 'Maintenance Information', order: 2 },
  ],
  fields: [
    { id: 'system:request_type', order: 0, required: true, sectionId: 'system:wr_request' },
    { id: 'system:order_from_department_id', order: 1, required: true, sectionId: 'system:wr_request' },
    { id: 'system:order_to_department_id', order: 2, required: true, sectionId: 'system:wr_request' },
    { id: 'system:asset_picker', order: 0, required: true, sectionId: 'custom:asset' },
    {
      id: 'field:48f33fb9-4a85-480f-881c-da0c709b947c',
      label: 'Short Description',
      order: 0,
      required: true,
      fieldType: 'text',
      sectionId: 'custom:maint',
    },
    {
      id: 'field:170ee346-5390-485d-82fc-7cee7ff7d2ed',
      label: 'Detailed Description',
      order: 1,
      required: false,
      fieldType: 'text',
      sectionId: 'custom:maint',
    },
    {
      id: 'field:8cd1f336-0dce-42eb-b9b2-2a77803ea2d1',
      label: 'Job Nature',
      order: 2,
      required: true,
      fieldType: 'dropdown',
      sectionId: 'custom:maint',
    },
    {
      id: 'field:d61fa31b-a04b-4d59-a7d9-11f4bd57f109',
      label: 'Job Priority',
      order: 3,
      required: true,
      fieldType: 'dropdown',
      options: [{ value: 'High', label: 'High' }, { value: 'Medium', label: 'Medium' }, { value: 'Low', label: 'Low' }],
      sectionId: 'custom:maint',
    },
    {
      id: 'field:5a842181-0f53-4bf8-91bb-fa5bca3b2a66',
      label: 'Remark',
      order: 4,
      required: false,
      fieldType: 'text',
      sectionId: 'custom:maint',
    },
  ],
  groups: [],
}

test('duplicate work request with custom Short Description layout field allows saving when only short description changes', () => {
  const cloneSource = {
    id: '50772f6e-86da-439c-b04a-95e8b4a9c036',
    short_description: 'PT -001 B is fluctuating',
    problem_description: '<p>PT -001 B is fluctuating </p>',
    request_type: 'user_self',
    order_to_department_id: 'aa7ca274-0654-47cb-be7e-a7726e21e04b',
    equipment_id: 'ea10e3ba-495d-42ee-b7a5-d9c69a9c5627',
    job_nature: 'Repair',
    priority: 'high',
    remarks: null,
    checklist_template_id: null,
  }

  // Native React state stays seeded to the source record while OrderedFormLayout edits extras.values
  const staleNativeState = {
    shortDescription: 'PT -001 B is fluctuating',
    problem: '<p>PT -001 B is fluctuating </p>',
    jobNature: 'Repair',
    priority: 'high',
    remarks: '',
  }

  const unchangedLayoutValues = {
    'field:48f33fb9-4a85-480f-881c-da0c709b947c': 'PT -001 B is fluctuating ',
    'field:170ee346-5390-485d-82fc-7cee7ff7d2ed': '<p>PT -001 B is fluctuating </p>',
    'field:8cd1f336-0dce-42eb-b9b2-2a77803ea2d1': 'Repair',
    'field:d61fa31b-a04b-4d59-a7d9-11f4bd57f109': 'High',
    'field:5a842181-0f53-4bf8-91bb-fa5bca3b2a66': '<p>PT -001 B is fluctuating </p>',
  }

  const unchangedResolved = resolveWorkRequestFormValues({
    hasLayout: true,
    layout: CUSTOM_FIELD_LAYOUT,
    layoutValues: unchangedLayoutValues,
    stateValues: staleNativeState,
  })
  const unchangedCheck = checkCloneChanged({
    source: cloneSource,
    next: {
      ...cloneSource,
      ...unchangedResolved,
    },
    toComparable: toWorkRequestCloneComparable,
    uniqueKeys: WORK_REQUEST_CLONE_UNIQUE_KEYS,
    compareKeys: WORK_REQUEST_CLONE_COMPARE_KEYS,
  })
  assert.equal(unchangedCheck.ok, false)
  assert.equal(unchangedCheck.message, CLONE_SHORT_DESCRIPTION_MESSAGE)

  // User edits ONLY Short Description in the layout input
  const editedLayoutValues = {
    ...unchangedLayoutValues,
    'field:48f33fb9-4a85-480f-881c-da0c709b947c':
      'PT -001 B is fluctuating - testing by changing only short description',
  }

  const editedResolved = resolveWorkRequestFormValues({
    hasLayout: true,
    layout: CUSTOM_FIELD_LAYOUT,
    layoutValues: editedLayoutValues,
    stateValues: staleNativeState,
  })
  assert.equal(
    editedResolved.short_description,
    'PT -001 B is fluctuating - testing by changing only short description',
  )

  const editedCheck = checkCloneChanged({
    source: cloneSource,
    next: {
      ...cloneSource,
      ...editedResolved,
    },
    toComparable: toWorkRequestCloneComparable,
    uniqueKeys: WORK_REQUEST_CLONE_UNIQUE_KEYS,
    compareKeys: WORK_REQUEST_CLONE_COMPARE_KEYS,
  })
  assert.equal(editedCheck.ok, true)
})

test('clearing optional custom layout fields (Detailed Description / Remark) does not fall back to stale state', () => {
  const resolved = resolveWorkRequestFormValues({
    hasLayout: true,
    layout: CUSTOM_FIELD_LAYOUT,
    layoutValues: {
      'field:48f33fb9-4a85-480f-881c-da0c709b947c': 'Updated short summary',
      'field:170ee346-5390-485d-82fc-7cee7ff7d2ed': '',
      'field:8cd1f336-0dce-42eb-b9b2-2a77803ea2d1': 'Breakdown',
      'field:d61fa31b-a04b-4d59-a7d9-11f4bd57f109': 'Low',
      'field:5a842181-0f53-4bf8-91bb-fa5bca3b2a66': '',
    },
    stateValues: {
      shortDescription: 'Old summary',
      problem: '<p>Old detailed description</p>',
      jobNature: 'Repair',
      priority: 'high',
      remarks: '<p>Old remark</p>',
    },
  })

  assert.equal(resolved.short_description, 'Updated short summary')
  assert.equal(resolved.problem_description, '')
  assert.equal(resolved.job_nature, 'Breakdown')
  assert.equal(resolved.is_breakdown, true)
  assert.equal(resolved.priority, 'low')
  assert.equal(resolved.remarks, '')
})

test('system layout fields and no-layout mode read directly from React state', () => {
  const systemLayout = {
    v: 1,
    sections: [{ id: 'system:wr_details', label: 'Details', order: 0 }],
    fields: [
      { id: 'system:short_description', order: 0, required: true, sectionId: 'system:wr_details' },
      { id: 'system:problem_description', order: 1, required: true, sectionId: 'system:wr_details' },
      { id: 'field:bound-nature', bindKey: 'job_nature', order: 2, sectionId: 'system:wr_details' },
      { id: 'system:priority', order: 3, required: true, sectionId: 'system:wr_details' },
      { id: 'system:remarks', order: 4, required: false, sectionId: 'system:wr_details' },
    ],
  }

  assert.equal(layoutUsesNativeWrField(systemLayout, 'short_description'), true)
  assert.equal(layoutUsesNativeWrField(systemLayout, 'job_nature'), true)
  assert.equal(layoutUsesNativeWrField(CUSTOM_FIELD_LAYOUT, 'short_description'), false)

  const stateValues = {
    shortDescription: 'Native short',
    problem: 'Native problem',
    jobNature: 'Breakdown',
    priority: 'high',
    remarks: 'Native remark',
  }

  const fromSystem = resolveWorkRequestFormValues({
    hasLayout: true,
    layout: systemLayout,
    layoutValues: {},
    stateValues,
  })
  assert.equal(fromSystem.short_description, 'Native short')
  assert.equal(fromSystem.problem_description, 'Native problem')
  assert.equal(fromSystem.job_nature, 'Breakdown')
  assert.equal(fromSystem.is_breakdown, true)
  assert.equal(fromSystem.priority, 'high')
  assert.equal(fromSystem.remarks, 'Native remark')

  const fromNoLayout = resolveWorkRequestFormValues({
    hasLayout: false,
    layout: null,
    layoutValues: { 'field:48f33fb9-4a85-480f-881c-da0c709b947c': 'Ignored' },
    stateValues,
  })
  assert.equal(fromNoLayout.short_description, 'Native short')
})

test('catalog:<id> fields and legacy record seeding work without overwriting existing layout values', () => {
  const catalogLayout = {
    v: 1,
    sections: [{ id: 'custom:s1', label: 'Main', order: 0 }],
    fields: [
      { id: 'catalog:cat-short', label: 'Short Description', order: 0, sectionId: 'custom:s1' },
      { id: 'field:f-priority', label: 'Job Priority', order: 1, options: [{ value: 'High', label: 'High' }], sectionId: 'custom:s1' },
      { id: 'field:f-nature', label: 'Job Nature', order: 2, sectionId: 'custom:s1' },
    ],
  }

  const seedPatch = seedWorkRequestLayoutValues({
    hasLayout: true,
    layout: catalogLayout,
    layoutValues: {
      'field:f-nature': 'Preventive',
    },
    record: {
      short_description: 'Legacy pump issue',
      priority: 'high',
      job_nature: 'Repair',
    },
  })

  // Missing fields get seeded (matching option casing for priority); existing 'Preventive' is preserved
  assert.deepEqual(seedPatch, {
    'cat-short': 'Legacy pump issue',
    'field:f-priority': 'High',
  })

  const resolved = resolveWorkRequestFormValues({
    hasLayout: true,
    layout: catalogLayout,
    layoutValues: {
      'cat-short': 'Edited catalog short',
      'field:f-priority': 'High',
      'field:f-nature': 'Preventive',
    },
    stateValues: {
      shortDescription: 'Legacy pump issue',
      problem: '',
      jobNature: 'Repair',
      priority: 'medium',
      remarks: '',
    },
  })
  assert.equal(resolved.short_description, 'Edited catalog short')
  assert.equal(resolved.priority, 'high')
  assert.equal(resolved.job_nature, 'Preventive')
})
