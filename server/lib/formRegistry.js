/**
 * Per-module form registry for Super Admin Form Builder.
 * Keep in sync with client/src/lib/formRegistry.js.
 */
import {
  LAYOUT_VERSION,
  catalogId,
  defaultColSpanForType,
  systemId,
} from './formLayoutIds.js'
import { ensureWorkOrderReliabilityFields } from '../shared/workOrderReliabilityFields.js'

function field(key, label, opts = {}) {
  return {
    id: systemId(key),
    key,
    label,
    fieldType: opts.type || 'text',
    required: Boolean(opts.required),
    locked: Boolean(opts.locked),
    colSpan: opts.colSpan || 25,
    compound: Boolean(opts.compound),
  }
}

function section(key, label, fields, extra = {}) {
  return {
    id: systemId(key),
    key,
    label,
    locked: Boolean(extra.locked),
    fields,
    ...(extra.filledBy ? { filledBy: extra.filledBy } : {}),
    ...(extra.stage ? { stage: extra.stage } : {}),
  }
}

function form(formId, label, systemSections, extra = {}) {
  const fields = systemSections.flatMap((item) => item.fields)
  return {
    formId,
    label,
    permissionKey: extra.permissionKey,
    allowCatalogFields: extra.allowCatalogFields !== false,
    catalogMode: extra.catalogMode || 'none',
    info: extra.info || null,
    systemSections,
    systemFields: fields,
    ...extra,
  }
}

function layoutFromSections(sections) {
  return {
    v: LAYOUT_VERSION,
    sections: sections.map((item, index) => ({
      id: item.id,
      order: index,
      label: item.label,
      ...(item.filledBy && item.filledBy !== 'any' ? { filledBy: item.filledBy } : {}),
      ...(item.stage ? { stage: item.stage } : {}),
    })),
    fields: sections.flatMap((item) => item.fields.map((itemField, index) => ({
      id: itemField.id,
      sectionId: item.id,
      order: index,
      colSpan: itemField.colSpan || 25,
      required: Boolean(itemField.required),
    }))),
    groups: [],
  }
}

const WARRANTY_WARRANTY = form('warranty.warranty', 'Warranty', [
  section('warranty_details', 'Details', [
    field('serial_number', 'Serial number'),
    field('vendor_id', 'Vendor', { type: 'dropdown' }),
    field('contact_name', 'Contact name'),
    field('contact_phone', 'Contact phone', { type: 'tel' }),
    field('contact_email', 'Contact email', { type: 'email' }),
  ]),
  section('warranty_items', 'Items', [
    field('items', 'Warranty items', { compound: true, colSpan: 100 }),
  ]),
  section('warranty_documents', 'Documents', [
    field('documents', 'Documents', { type: 'file', compound: true, colSpan: 100 }),
  ]),
], { permissionKey: 'warranty_manager', catalogMode: 'all' })

const WORK_REQUEST_CREATE = form('work_request.create', 'Work request', [
  section('wr_request', 'Request information', [
    field('request_type', 'Request type', { type: 'dropdown', required: true }),
    field('order_from_department_id', 'Order from', { type: 'dropdown', required: true }),
    field('order_to_department_id', 'Order to', { type: 'dropdown', required: true }),
  ]),
  section('wr_asset', 'Asset', [
    field('asset_picker', 'Asset picker', { compound: true, required: true, colSpan: 100 }),
  ]),
  section('wr_details', 'Details', [
    field('short_description', 'Short description', { required: true }),
    field('problem_description', 'Problem description', { type: 'textarea', required: true, colSpan: 100 }),
    field('job_nature', 'Job nature', { type: 'dropdown' }),
    field('priority', 'Priority', { type: 'dropdown' }),
    field('remarks', 'Remarks', { type: 'textarea', colSpan: 100 }),
  ]),
  section('wr_attachments', 'Attachments', [
    field('attachments', 'Attachments', { type: 'file', compound: true, colSpan: 100 }),
  ]),
  section('wr_breakdown', 'Breakdown fields', [
    field('breakdown', 'Breakdown fields', { compound: true, colSpan: 100 }),
  ]),
], { permissionKey: 'work_request_create', catalogMode: 'all' })

function woAssignmentSection({ requiredAssignees = true, jobNature = false } = {}) {
  return section('wo_assign', 'Assignment', [
    field('assignee_ids', 'Technicians', { type: 'dropdown', required: requiredAssignees, compound: true, colSpan: 100 }),
    field('work_center', 'Work center', { type: 'dropdown', required: true }),
    ...(jobNature ? [field('job_nature', 'Job nature', { type: 'dropdown' })] : []),
    field('priority', 'Priority', { type: 'dropdown' }),
    field('planned_start_at', 'Planned start', { type: 'datetime' }),
    field('planned_end_at', 'Planned end', { type: 'datetime' }),
    field('assignment_remarks', 'Assignment remarks', { type: 'textarea', colSpan: 100 }),
  ], { filledBy: 'order_to_dept_head', stage: 'assignment' })
}

function woExecutionSections({ includePermit = true, includeDailyLogs = true, includeDocs = true } = {}) {
  const sections = []
  if (includePermit) {
    sections.push(section('wo_permit', 'Permit details', [
      field('permit_details', 'Permit details', { compound: true, colSpan: 100 }),
    ], { filledBy: 'technician', stage: 'execution' }))
  }
  sections.push(section('wo_execution', 'Work execution', [
    field('work_stamps', 'Work start / end', { compound: true, required: true, locked: true, colSpan: 100 }),
    field('labour_count', 'Labour count', { type: 'number' }),
    field('vendor_id', 'Vendor', { type: 'dropdown' }),
    field('vendor_expense', 'Vendor expense', { type: 'number' }),
    field('breakdown_times', 'Breakdown times', { compound: true, colSpan: 100 }),
  ], { filledBy: 'technician', stage: 'execution' }))
  if (includeDailyLogs) {
    sections.push(section('wo_daily_logs', 'Daily logs', [
      field('daily_logs', 'Daily logs', { compound: true, colSpan: 100 }),
    ], { filledBy: 'technician', stage: 'execution' }))
  }
  if (includeDocs) {
    sections.push(section('wo_docs', 'Maintenance documentation', [
      field('job_description', 'Detailed job description', { type: 'textarea', required: true, colSpan: 100 }),
      field('root_cause', 'Root cause analysis', { type: 'textarea', required: true, colSpan: 100 }),
      field('action_taken', 'Action taken', { type: 'textarea', required: true, colSpan: 100 }),
      field('material_consumed', 'Material consumed', { compound: true, required: true, colSpan: 100 }),
      field('special_tools_used', 'Special tools used', { type: 'textarea', colSpan: 100 }),
      field('safety_precautions', 'Safety precautions', { type: 'textarea', colSpan: 100 }),
      field('dos_and_donts', 'Do\'s and Don\'ts', { compound: true, colSpan: 100 }),
      field('lessons_learned', 'Lessons learned', { type: 'textarea', colSpan: 100 }),
      field('execution_remarks', 'Remarks', { type: 'textarea', colSpan: 100 }),
      field('execution_files', 'Technician photos & files', { type: 'file', compound: true, colSpan: 100 }),
    ], { filledBy: 'technician', stage: 'execution' }))
  }
  sections.push(section('wo_closeout', 'Supervisor verification', [
    field('verification_remarks', 'Verification remarks', { type: 'textarea', colSpan: 100 }),
  ], { filledBy: 'supervisor', stage: 'closeout' }))
  return sections
}

const WR_TO_WO_INFO = 'Work Request fields stay on the Work Request form and show read-only after conversion. Design assignment (who the Order To department head fills) and technician execution here.'

const WORK_ORDERS_FROM_REQUEST = form(
  'work_orders.from_work_request',
  'Work Request to Work Order',
  [woAssignmentSection({ requiredAssignees: true, jobNature: true }), ...woExecutionSections()],
  {
    permissionKey: 'work_orders_received',
    catalogMode: 'all',
    inheritFromFormId: 'work_request.create',
    inheritFromLabel: 'Work request',
    info: WR_TO_WO_INFO,
  },
)

const WORK_ORDERS_FROM_PM = form(
  'work_orders.from_pm',
  'PM Schedule to Work Order',
  [
    section('wo_pm_checklist', 'Checklist', [
      field('checklist_execution', 'Checklist', { compound: true, colSpan: 100 }),
    ], { filledBy: 'technician', stage: 'execution' }),
    section('wo_pm_close', 'Material consumed & Do\'s / Don\'ts', [
      field('material_consumed', 'Material consumed', { compound: true, colSpan: 100 }),
      field('dos_and_donts', 'Do\'s and Don\'ts', { compound: true, colSpan: 100 }),
    ], { filledBy: 'technician', stage: 'execution' }),
    section('wo_closeout', 'Supervisor verification', [
      field('verification_remarks', 'Verification remarks', { type: 'textarea', colSpan: 100 }),
    ], { filledBy: 'supervisor', stage: 'closeout' }),
  ],
  {
    permissionKey: 'work_orders_scheduled',
    catalogMode: 'all',
    info: 'Shown on scheduled PM work orders after generation. Checklist comes from the PM plan.',
  },
)

const WORK_ORDERS_MANUAL = form(
  'work_orders.manual',
  'Manual work order',
  [
    section('wo_info', 'Workorder Information', [
      field('request_type', 'Request type', { type: 'dropdown' }),
      field('order_from_department_id', 'Order from', { type: 'dropdown' }),
      field('order_to_department_id', 'Order to', { type: 'dropdown', required: true }),
    ], { stage: 'create' }),
    section('wo_asset', 'Asset information', [
      field('asset_picker', 'Asset picker', { compound: true, required: true, colSpan: 100 }),
    ], { stage: 'create' }),
    section('wo_maintenance', 'Maintenance Information', [
      field('short_description', 'Short description', { required: true, colSpan: 100 }),
      field('problem_description', 'Detailed description', { type: 'textarea', colSpan: 100 }),
      field('job_nature', 'Job nature', { type: 'dropdown' }),
      field('priority', 'Job priority', { type: 'dropdown', required: true }),
      field('remarks', 'Remark', { type: 'textarea' }),
    ], { stage: 'create' }),
    section('wo_activity', 'Activity Information', [
      field('permit_details', 'Permit details', { compound: true, colSpan: 100 }),
      field('vendor_id', 'Vendor', { type: 'dropdown' }),
      field('vendor_expense', 'Vendor expense', { type: 'number' }),
      field('labour_count', 'Labour count', { type: 'number' }),
      field('work_stamps', 'Work start / end', { compound: true, colSpan: 100 }),
    ], { stage: 'create' }),
    section('wo_docs', 'Detailed Work Description', [
      field('job_description', 'Detailed job description', { type: 'textarea', colSpan: 100 }),
      field('root_cause', 'Root cause analysis', { type: 'textarea', colSpan: 100 }),
      field('action_taken', 'Action taken', { type: 'textarea', colSpan: 100 }),
      field('material_consumed', 'Material consumed', { compound: true, colSpan: 100 }),
      field('special_tools_used', 'Special tools used', { type: 'textarea', colSpan: 100 }),
      field('safety_precautions', 'Safety precautions', { type: 'textarea', colSpan: 100 }),
      field('execution_remarks', 'Remarks', { type: 'textarea', colSpan: 100 }),
    ], { stage: 'create' }),
    section('wo_attended', 'Attended by', [
      field('assignment', 'Order to / attended department', { compound: true, required: true, colSpan: 100 }),
    ], { stage: 'create' }),
  ],
  {
    permissionKey: 'work_orders_manual',
    catalogMode: 'all',
    info: 'Filled after work is already done. Shown as a stagewise form (two sections per page). There is no assignment workflow.',
  },
)

const WORK_ORDERS_USER_SELF = form(
  'work_orders.user_self',
  'User Self Request',
  [woAssignmentSection({ requiredAssignees: false }), ...woExecutionSections()],
  {
    permissionKey: 'work_orders_received',
    catalogMode: 'all',
    inheritFromFormId: 'work_request.create',
    inheritFromLabel: 'Work request',
    info: 'User self requests auto-convert and are assigned to the person who created the request.',
  },
)

const PM_PLAN = form('pm.plan', 'PM plan', [
  section('pm_details', 'Plan details', [
    field('name', 'Name', { required: true }),
    field('department_id', 'Department', { type: 'dropdown', required: true }),
    field('activity_type_id', 'Activity type', { type: 'dropdown', required: true }),
    field('work_center', 'Work center', { type: 'dropdown', required: true }),
    field('priority', 'Priority', { required: true }),
    field('status', 'Status', { required: true }),
    field('location_id', 'Location', { type: 'dropdown' }),
    field('asset_picker', 'Asset picker', { compound: true, required: true, colSpan: 100 }),
    field('schedule', 'Schedule', { compound: true, required: true, colSpan: 100 }),
  ]),
  section('pm_technicians', 'Technicians', [
    field('technician_ids', 'Technicians', { compound: true, colSpan: 100 }),
  ]),
  section('pm_checklist', 'Checklist', [
    field('checklist_template_id', 'Checklist template', { type: 'dropdown' }),
  ]),
], { permissionKey: 'work_orders_scheduled', catalogMode: 'all' })

const EQUIPMENT_CREATE = form('equipment.create', 'Assets', [
  section('equipment_identity', 'Identity', [
    field('name', 'Name', { required: true }),
    field('code', 'Code'),
  ]),
  section('equipment_placement', 'Placement', [
    field('location_id', 'Location', { type: 'dropdown', required: true }),
    field('department_id', 'Department', { type: 'dropdown', required: true }),
  ]),
  section('equipment_image', 'Image', [
    field('image', 'Image', { type: 'file', compound: true, colSpan: 100 }),
  ]),
], { permissionKey: 'equipment', catalogMode: 'equipment' })

export const MODULE_FORM_GROUPS = [
  {
    moduleId: 'work_request',
    label: 'Work Request',
    forms: [WORK_REQUEST_CREATE],
  },
  {
    moduleId: 'work_orders',
    label: 'Work Orders',
    forms: [
      WORK_ORDERS_FROM_REQUEST,
      WORK_ORDERS_FROM_PM,
      WORK_ORDERS_MANUAL,
      WORK_ORDERS_USER_SELF,
    ],
  },
  {
    moduleId: 'work_orders_scheduled',
    label: 'PM Schedule',
    forms: [PM_PLAN],
  },
  {
    moduleId: 'warranty_manager',
    label: 'Warranty Manager',
    forms: [WARRANTY_WARRANTY],
  },
  {
    moduleId: 'equipment',
    label: 'Assets',
    forms: [EQUIPMENT_CREATE],
  },
]

export const FORM_REGISTRY = MODULE_FORM_GROUPS.flatMap((group) => (
  group.forms.map((item) => ({
    ...item,
    moduleId: group.moduleId,
    moduleLabel: group.label,
  }))
))

const FORM_BY_ID = new Map(FORM_REGISTRY.map((item) => [item.formId, item]))
const ALL_SYSTEM_SECTIONS = new Set()
const ALL_SYSTEM_FIELDS = new Set()
for (const form of FORM_REGISTRY) {
  for (const section of form.systemSections || []) ALL_SYSTEM_SECTIONS.add(section.id)
  for (const field of form.systemFields || []) ALL_SYSTEM_FIELDS.add(field.id)
}

export function getFormDef(formId) {
  return FORM_BY_ID.get(formId) || null
}

export function isKnownSystemSection(id) {
  return ALL_SYSTEM_SECTIONS.has(id)
}

export function isKnownSystemField(id) {
  return ALL_SYSTEM_FIELDS.has(id)
}

export function isFormId(formId) {
  return FORM_BY_ID.has(formId)
}

export function getModuleFormGroup(moduleId) {
  return MODULE_FORM_GROUPS.find((group) => group.moduleId === moduleId) || null
}

export function requiredSystemFields(formDef) {
  return (formDef?.systemFields || []).filter((item) => item.required || item.locked)
}

function filterCatalogParents(formDef, catalogFields) {
  const parents = (catalogFields || []).filter((row) => (
    row.kind === 'parent' && row.is_active !== false
  ))
  if (formDef.catalogMode === 'equipment') {
    return parents.filter((row) => row.field_source === 'equipment')
  }
  if (formDef.catalogMode === 'all') return parents
  return []
}

export function buildDefaultLayout(formDef, catalogFields = []) {
  const systemLayout = formDef?.formId === 'equipment.create'
    ? { v: LAYOUT_VERSION, sections: [], fields: [], groups: [] }
    : layoutFromSections(formDef.systemSections || [])
  if (formDef.catalogMode === 'none' || !formDef.allowCatalogFields) {
    return ensureWorkOrderReliabilityFields(systemLayout, formDef?.formId)
  }

  const sections = (catalogFields || [])
    .filter((row) => row.kind === 'section' && row.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name)))
  const parents = filterCatalogParents(formDef, catalogFields)
  const extraSections = []
  const extraFields = []
  const offset = systemLayout.sections.length

  sections.forEach((catalogSection, index) => {
    const sectionId = catalogId(catalogSection.id)
    const sectionParents = parents
      .filter((parent) => parent.section_id === catalogSection.id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name)))
    if (!sectionParents.length) return
    extraSections.push({ id: sectionId, order: offset + extraSections.length })
    sectionParents.forEach((parent, fieldIndex) => {
      extraFields.push({
        id: catalogId(parent.id),
        sectionId,
        order: fieldIndex,
        colSpan: defaultColSpanForType(parent.field_type),
      })
    })
  })

  const layout = {
    v: LAYOUT_VERSION,
    sections: [...systemLayout.sections, ...extraSections.map((item, index) => ({ ...item, order: offset + index }))],
    fields: [...systemLayout.fields, ...extraFields],
    groups: [],
  }
  return ensureWorkOrderReliabilityFields(layout, formDef?.formId)
}

export function publicFormMeta(formDef) {
  if (!formDef) return null
  return {
    formId: formDef.formId,
    label: formDef.label,
    moduleId: formDef.moduleId,
    moduleLabel: formDef.moduleLabel,
    permissionKey: formDef.permissionKey,
    allowCatalogFields: formDef.allowCatalogFields,
    catalogMode: formDef.catalogMode,
    info: formDef.info || null,
    inheritFromFormId: formDef.inheritFromFormId || null,
    inheritFromLabel: formDef.inheritFromLabel || null,
    systemSections: formDef.systemSections,
    systemFields: formDef.systemFields,
  }
}
