import PDFDocument from 'pdfkit'
import { supabaseAdmin } from '../services/supabase.js'
import { displayWorkOrderNumber, loadWorkOrderTimeline } from './workOrderService.js'
import { isScheduledWorkOrder } from './workOrderOrigin.js'
import { getWorkRequestById } from './workRequestService.js'
import { listWorkOrderDailyLogs, sanitizeDailyLogMaterials } from './workOrderDailyLogService.js'
import { loadOrgLetterhead } from './reportService.js'
import { resolveProgressPercent } from './statusProgress.js'
import { listOrgStatuses } from './orgStatusService.js'
import { formatDisplayDate, formatDisplayDateTime } from './displayDate.js'
import { plainTextFromRich } from './richText.js'
import { getChecklistTemplate } from './checklistService.js'
import { formatCurrencyAmount, resolveVendorCurrency } from '../shared/currencies.js'
import {
  CHECKLIST_EXTRA_COLUMNS,
  checklistExtraKey,
  checklistExtraValue,
  isChecklistExtraKey,
} from '../shared/checklistColumns.js'

const COMPLETED_STATUSES = new Set(['completed', 'verified', 'closed'])

const SOURCE_LABELS = {
  approved_work_request: 'Work request',
  preventive_maintenance: 'Preventive maintenance',
  manual: 'Manual',
  breakdown: 'Work request',
  user_self_request: 'User self request',
}

const PERMIT_LABELS = {
  hot_work: 'Hot Work Permit',
  cold_work: 'Cold Work Permit',
  confined_space: 'Confined Space Permit',
  excavation: 'Excavation Permit',
  electrical_isolation: 'Electrical Isolation',
  loto: 'LOTO',
  height_work: 'Height Work',
  radiography: 'Radiography',
}

function httpError(message, status = 400) {
  const err = new Error(message)
  err.status = status
  return err
}

function isCompletedStatus(status) {
  return COMPLETED_STATUSES.has(String(status || '').toLowerCase())
}

function prettyLabel(key) {
  return String(key || '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function prettyStatus(value) {
  return prettyLabel(value)
}

function parseJsonValue(raw) {
  if (raw == null || raw === '') return null
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function isIsoDate(value) {
  return typeof value === 'string' && (
    /^\d{4}-\d{2}-\d{2}T/.test(value) || /^\d{4}-\d{2}-\d{2}$/.test(value)
  )
}

function formatWhen(value) {
  if (!value) return ''
  if (typeof value === 'string' && value.length <= 10) {
    return formatDisplayDate(value) || String(value)
  }
  return formatDisplayDateTime(value) || String(value)
}

function personName(person) {
  if (!person) return ''
  if (typeof person === 'string') return person
  return person.display_name || person.full_name || person.name || person.email || ''
}

function displayText(value, { empty = '—' } = {}) {
  if (value == null || value === '') return empty
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : empty
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (isIsoDate(trimmed)) return formatWhen(trimmed) || empty
    if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && (trimmed.includes('"files"') || trimmed.includes('"name"'))) {
      const parsed = parseJsonValue(trimmed)
      if (parsed) return displayText(parsed, { empty })
    }
    return plainTextFromRich(value) || empty
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => displayText(item, { empty: '' }))
      .filter(Boolean)
    return parts.length ? parts.join(', ') : empty
  }
  if (typeof value === 'object') {
    if (Array.isArray(value.files)) return attachmentNames(value.files) || empty
    if (value.label != null && plainTextFromRich(value.label)) return plainTextFromRich(value.label)
    if (value.name != null && plainTextFromRich(value.name)) return plainTextFromRich(value.name)
    if (value.full_name != null) return personName(value)
    if (Array.isArray(value.values)) return displayText(value.values, { empty })
    try {
      return plainTextFromRich(JSON.stringify(value)) || empty
    } catch {
      return empty
    }
  }
  return String(value)
}

function attachmentNames(files) {
  const list = Array.isArray(files) ? files : []
  return list
    .map((file) => (typeof file === 'string' ? file : (file?.name || file?.path || '')))
    .map((name) => String(name).trim())
    .filter(Boolean)
    .join(', ')
}

function line(label, value) {
  return [label, value]
}

function maybeLine(label, value) {
  const text = displayText(value, { empty: '' })
  if (!text) return null
  return [label, value]
}

function compact(lines) {
  return (lines || []).filter(Boolean)
}

function section(heading, lines) {
  const next = compact(lines)
  if (!next.length) return null
  return { heading, lines: next }
}

function formatDosDonts(raw) {
  const parsed = parseJsonValue(raw)
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const dos = String(parsed.dos || '').trim()
    const donts = String(parsed.donts || parsed.dont || '').trim()
    return [dos && `Do: ${dos}`, donts && `Don't: ${donts}`].filter(Boolean).join('\n')
  }
  return String(raw || '').trim()
}

function parseMaterialRows(raw) {
  if (Array.isArray(raw)) return sanitizeDailyLogMaterials(raw)
  const parsed = parseJsonValue(raw)
  if (Array.isArray(parsed)) return sanitizeDailyLogMaterials(parsed)
  if (typeof raw === 'string' && raw.trim()) {
    return [{ code: '', description: raw.trim(), uom: '', qty: '' }]
  }
  return []
}

const MATERIAL_COLUMNS = [
  { key: 'sno', label: 'S.No', width: 0.08, align: 'center' },
  { key: 'code', label: 'Material code', width: 0.2 },
  { key: 'description', label: 'Material description', width: 0.44 },
  { key: 'uom', label: 'UOM', width: 0.14, align: 'center' },
  { key: 'qty', label: 'Qty', width: 0.14, align: 'center' },
]

function materialTable(raw) {
  const rows = parseMaterialRows(raw)
  if (!rows.length) return null
  return {
    columns: MATERIAL_COLUMNS,
    rows: rows.map((row, index) => ({
      sno: String(index + 1),
      code: row.code || '—',
      description: row.description || '—',
      uom: row.uom || '—',
      qty: row.qty || '—',
    })),
  }
}

function permitTypeLabel(type) {
  if (!type) return ''
  return PERMIT_LABELS[type] || prettyLabel(type)
}

function permitSections(order) {
  const required = Boolean(order?.permit_required)
  const details = Array.isArray(order?.permit_details) ? order.permit_details : []
  const types = Array.isArray(order?.permit_types) ? order.permit_types : []
  const rows = details.length
    ? details
    : types.map((type) => ({ type }))
  const fallback = (!rows.length && (order?.permit_number || order?.permit_issue_at || order?.permit_expiry_at))
    ? [{
      type: types[0] || '',
      number: order.permit_number,
      issue_at: order.permit_issue_at,
      expiry_at: order.permit_expiry_at,
    }]
    : rows

  const lines = [line('Permit required', required ? 'Yes' : 'No')]
  fallback.forEach((row, index) => {
    const prefix = fallback.length > 1 ? `Permit ${index + 1} ` : ''
    lines.push(maybeLine(`${prefix}Type`, permitTypeLabel(row.type)))
    lines.push(maybeLine(`${prefix}Number`, row.number || order.permit_number))
    lines.push(maybeLine(`${prefix}Issue date`, row.issue_at || order.permit_issue_at))
    lines.push(maybeLine(`${prefix}Expiry date`, row.expiry_at || order.permit_expiry_at))
  })
  lines.push(maybeLine('Permit attachments', attachmentNames(order?.permit_attachments)))
  return section('Permit details', lines)
}

function hierarchyLines(steps) {
  const list = Array.isArray(steps) ? steps : []
  const seen = new Set()
  const lines = []
  for (const step of list) {
    const name = String(step?.field_name || step?.label || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    lines.push(line(name, step.value || step.value_text || ''))
  }
  return lines
}

function layoutFieldLines(fields) {
  return (Array.isArray(fields) ? fields : [])
    .map((field) => maybeLine(field.label || field.name || prettyLabel(field.id), field.value || field.display_value || field.value_text))
}

const CHECKLIST_COLUMNS = [
  { key: 'no', label: '#', width: 0.05, align: 'center' },
  { key: 'item', label: 'Checklist item', width: 0.22 },
  { key: 'action_performance', label: 'Action performance', width: 0.15 },
  { key: 'current_value', label: 'Current Value', width: 0.12 },
  { key: 'after_repair', label: 'After Repair', width: 0.1, align: 'center' },
  { key: 'findings', label: 'Findings', width: 0.18 },
  { key: 'corrective_action', label: 'Corrective action', width: 0.18 },
]

function hasChecklistAnswer(value) {
  if (value === true) return true
  if (value == null || value === false) return false
  if (Array.isArray(value)) return value.some(hasChecklistAnswer)
  return displayText(value, { empty: '' }).trim() !== ''
}

function isChecklistFieldAnswered(field, value) {
  if (field.field_type === 'checkbox') return value === true
  return hasChecklistAnswer(value)
}

function checklistResponse(field, value) {
  if (field.field_type === 'checkbox') return value === true ? 'Done' : '—'
  if (!hasChecklistAnswer(value)) return '—'
  return displayText(value)
}

function checklistExtraDisplay(column, value) {
  if (column.valueType === 'boolean') {
    if (value === true) return 'Yes'
    if (value === false) return 'No'
    return '—'
  }
  if (!hasChecklistAnswer(value)) return '—'
  return displayText(value)
}

function checklistRowExtras(fieldId, answers) {
  const extras = {}
  for (const column of CHECKLIST_EXTRA_COLUMNS) {
    extras[column.key] = checklistExtraDisplay(column, checklistExtraValue(answers, fieldId, column.key))
  }
  return extras
}

function checklistFieldOrExtrasFilled(field, answers) {
  if (isChecklistFieldAnswered(field, answers[field.id])) return true
  return CHECKLIST_EXTRA_COLUMNS.some((column) => {
    const key = checklistExtraKey(field.id, column.key)
    if (!key) return false
    const value = answers[key]
    if (column.valueType === 'boolean') return value === true || value === false
    return hasChecklistAnswer(value)
  })
}

function checklistFieldName(field) {
  return String(field.name || field.label || prettyLabel(field.id) || 'Item')
}

function hasChecklistStoredValue(key, value) {
  if (isChecklistExtraKey(key) && (value === true || value === false)) return true
  return hasChecklistAnswer(value)
}

/** Same grouping the checklist form uses on screen: sections in order, fields in order. */
function checklistGroups(snapshot) {
  const fields = Array.isArray(snapshot?.fields) ? snapshot.fields : []
  const sections = Array.isArray(snapshot?.sections) ? snapshot.sections : []
  const bySort = (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
  const sectioned = fields.filter((field) => field.section_id)
  const bySection = new Map()
  for (const field of sectioned) {
    const list = bySection.get(field.section_id) || []
    list.push(field)
    bySection.set(field.section_id, list)
  }
  const groups = [...sections]
    .sort(bySort)
    .map((section) => ({
      name: section.name || 'Checklist',
      fields: (bySection.get(section.id) || []).sort(bySort),
    }))
    .filter((group) => group.fields.length > 0)
  if (groups.length) return groups
  return sectioned.length
    ? [{ name: 'Inspection items', fields: [...sectioned].sort(bySort) }]
    : []
}

/**
 * One checklist rendered as its own PDF page: every item in a #/item/response table,
 * grouped by checklist section. Returns null when nothing has been filled in.
 */
function checklistSection(snapshot, values, { label }) {
  const groups = checklistGroups(snapshot)
  const all = groups.flatMap((group) => group.fields)
  if (!all.length) return null
  const answers = values && typeof values === 'object' ? values : {}
  const done = all.filter((field) => checklistFieldOrExtrasFilled(field, answers)).length
  if (!done) return null

  let index = 0
  const tables = groups.map((group) => ({
    title: group.name,
    columns: CHECKLIST_COLUMNS,
    rows: group.fields.map((field) => {
      index += 1
      return {
        no: String(index),
        item: checklistFieldName(field),
        action_performance: checklistResponse(field, answers[field.id]),
        ...checklistRowExtras(field.id, answers),
      }
    }),
  }))

  return {
    heading: `${label} — ${snapshot?.name || 'Checklist'}`,
    pageBreakBefore: true,
    tables,
  }
}

const CHECKLIST_TYPE_LABELS = {
  checkbox: 'Boolean (checkbox)',
  dropdown: 'Dropdown',
  radio: 'Radio button',
  numeric: 'Number',
  decimal: 'Decimal',
  short_text: 'Text field',
  multiline: 'Multi-line text',
  date: 'Date',
  time: 'Time',
  image: 'Image upload',
  signature: 'Signature',
  qr: 'QR code scan',
  barcode: 'Barcode scan',
}

const CHECKLIST_DEFINITION_COLUMNS = [
  { key: 'no', label: '#', width: 0.06, align: 'center' },
  { key: 'item', label: 'Checklist item', width: 0.38 },
  { key: 'type', label: 'Response type', width: 0.18 },
  { key: 'options', label: 'Options', width: 0.28 },
  { key: 'required', label: 'Required', width: 0.1, align: 'center' },
]

function checklistDefinitionRow(field, index) {
  const options = Array.isArray(field.options) ? field.options.filter(Boolean) : []
  return {
    no: String(index),
    item: checklistFieldName(field),
    type: CHECKLIST_TYPE_LABELS[field.field_type] || prettyLabel(field.field_type) || '—',
    options: options.length ? options.join(', ') : '—',
    required: field.is_required ? 'Yes' : 'No',
  }
}

/**
 * Checklist master export: one table per section listing every item with its
 * response type, options and whether it is required.
 */
export function checklistTemplateSections(template) {
  const bySort = (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
  const sections = [...(template?.sections || [])].sort(bySort)
  const unsectioned = [...(template?.unsectioned_fields || [])].sort(bySort)

  let index = 0
  const tables = sections.map((item, position) => {
    const fields = [...(item.fields || [])].sort(bySort)
    const rows = fields.length
      ? fields.map((field) => {
        index += 1
        return checklistDefinitionRow(field, index)
      })
      : [{ no: '—', item: 'No items in this section yet', type: '—', options: '—', required: '—' }]
    return {
      title: `Section ${position + 1}: ${item.name || 'Untitled'} (${fields.length} ${fields.length === 1 ? 'item' : 'items'})`,
      columns: CHECKLIST_DEFINITION_COLUMNS,
      rows,
    }
  })

  if (unsectioned.length) {
    tables.push({
      title: `Items without a section (${unsectioned.length})`,
      columns: CHECKLIST_DEFINITION_COLUMNS,
      rows: unsectioned.map((field) => {
        index += 1
        return checklistDefinitionRow(field, index)
      }),
    })
  }

  const body = tables.length
    ? { heading: 'Sections and items', tables }
    : { heading: 'Sections and items', lines: [line('Items', 'No sections or items have been added yet.')] }

  return [body]
}

/** Work order answers: the WO row, overlaid with each day's saved answers (later days win). */
function workOrderChecklistValues(order) {
  const merged = order?.checklist_values && typeof order.checklist_values === 'object'
    ? { ...order.checklist_values }
    : {}
  const logs = [...(Array.isArray(order?.daily_logs) ? order.daily_logs : [])].sort((a, b) => (
    String(a.log_date || '').localeCompare(String(b.log_date || ''))
  ))
  for (const log of logs) {
    const dayValues = log.field_snapshot?.checklist_values
    if (!dayValues || typeof dayValues !== 'object') continue
    for (const [key, value] of Object.entries(dayValues)) {
      if (hasChecklistStoredValue(key, value)) merged[key] = value
    }
  }
  return merged
}

export function checklistSections(request, order) {
  const requestSection = request
    ? checklistSection(request.checklist_snapshot, request.checklist_values, { label: 'Request checklist' })
    : null
  let orderSection = null
  if (order) {
    const snapshot = checklistGroups(order.checklist_snapshot).length
      ? order.checklist_snapshot
      : request?.checklist_snapshot
    orderSection = checklistSection(snapshot, workOrderChecklistValues(order), { label: 'Work order checklist' })
  }
  return [requestSection, orderSection].filter(Boolean)
}

/**
 * Assemble WO PDF body sections. PM work orders omit embedded checklist pages
 * (those ship as a separate annexure PDF).
 */
export function workOrderPdfSections(request, order, { includeAsset = true, statuses = [], companyCurrency = '' } = {}) {
  const embedChecklist = order?.source_type !== 'preventive_maintenance'
  return [
    ...workRequestSections(request),
    ...workOrderSections(order, { includeAsset, statuses, companyCurrency }),
    ...(embedChecklist ? checklistSections(request, order) : []),
  ]
}

/**
 * Standalone PM checklist annexure document (no WO body). Caller adds letterhead.
 */
export function buildWorkOrderChecklistAnnexureDocument(order) {
  if (!order) throw httpError('Work order not found.', 404)
  const snapshot = checklistGroups(order.checklist_snapshot).length
    ? order.checklist_snapshot
    : null
  const checklist = checklistSection(snapshot, workOrderChecklistValues(order), {
    label: 'Annexure — PM Checklist',
  })
  if (!checklist) {
    throw httpError('The checklist annexure is available after the inspection checklist is saved.', 409)
  }

  const woNumber = order.wo_number || 'work-order'
  const cover = {
    heading: 'PM checklist annexure',
    lines: compact([
      line('Work order', woNumber),
      maybeLine('Status', prettyStatus(order.status)),
      maybeLine('Checklist', snapshot?.name),
      maybeLine('Asset', order.equipment?.name || order.equipment?.equipment_name),
      maybeLine('Asset code', order.equipment?.code || order.equipment?.tag_number),
    ]),
  }

  return {
    title: `${woNumber} — ${snapshot?.name || 'PM checklist'}`,
    filename: `${woNumber}-checklist-annexure.pdf`,
    sections: [
      cover,
      { ...checklist, pageBreakBefore: true },
    ],
  }
}

function timelineLines(events) {
  return (Array.isArray(events) ? events : []).map((event) => {
    const isAutoApproved = event?.event_type === 'auto_approved'
    const actor = isAutoApproved ? null : personName(event.actor)
    const change = event.previous_status || event.new_status
      ? `${prettyStatus(event.previous_status || '')}${event.previous_status && event.new_status ? ' → ' : ''}${prettyStatus(event.new_status || '')}`
      : (isAutoApproved ? 'Auto Approved by System' : prettyStatus(event.event_type))
    const message = [event.message, event.remarks].filter(Boolean).join(' — ')
    const detail = [change, message, actor && `by ${actor}`].filter(Boolean).join(' · ')
    return line(formatWhen(event.created_at) || 'Event', detail || prettyStatus(event.event_type))
  })
}

function processExtraLines(extras) {
  if (!extras || typeof extras !== 'object') return []
  return Object.entries(extras).map(([key, value]) => {
    if (value == null || value === '') return null
    const label = prettyLabel(String(key).replace(/^catalog:/, '').replace(/[_-]+/g, ' '))
    const display = Array.isArray(value)
      ? value.map((item) => (item && typeof item === 'object' ? (item.name || item.label || item.id) : item)).filter(Boolean).join(', ')
      : (typeof value === 'object' ? JSON.stringify(value) : value)
    return maybeLine(label, display)
  }).filter(Boolean)
}

function dailyLogSections(logs) {
  const sorted = [...(Array.isArray(logs) ? logs : [])].sort((a, b) => (
    String(a.log_date || '').localeCompare(String(b.log_date || ''))
  ))
  return sorted.map((log) => {
    const snap = log.field_snapshot && typeof log.field_snapshot === 'object'
      ? log.field_snapshot
      : {}
    const hasSnap = Object.keys(snap).length > 0
    const lines = compact([
      maybeLine('Started', log.started_at),
      maybeLine('Updated', log.updated_at || log.ended_at),
      maybeLine('Labour count', snap.labour_count ?? log.labour_count),
      maybeLine('Work start', snap.work_start_at),
      maybeLine('Work end', snap.work_end_at),
      maybeLine('Detailed job description', snap.job_description),
      maybeLine('Root cause analysis', snap.root_cause),
      maybeLine('Action taken', snap.action_taken),
      maybeLine('Special tools used', snap.special_tools_used),
      maybeLine('Safety precautions', snap.safety_precautions),
      maybeLine("Do's and don'ts", formatDosDonts(snap.dos_and_donts)),
      maybeLine('Lessons learned', snap.lessons_learned),
      maybeLine('Execution remarks', snap.execution_remarks),
      maybeLine('Work done', snap.work_done || (!hasSnap ? log.work_done : null)),
      maybeLine('Remarks', snap.remarks || (!hasSnap ? log.remarks : null)),
      ...processExtraLines(snap.process_extras),
    ])
    const table = materialTable(snap.material_rows || log.materials)
    if (!lines.length && !table) return null
    const stamp = formatWhen(log.updated_at || log.ended_at || log.started_at)
    return {
      heading: `Day record — ${log.log_date || stamp || 'Day'}${stamp ? ` · ${stamp}` : ''}`,
      lines,
      table,
    }
  }).filter(Boolean)
}

function equipmentLines(equipment) {
  if (!equipment) return []
  return compact([
    maybeLine('Asset', equipment.name || equipment.equipment_name),
    maybeLine('Code', equipment.code || equipment.tag_number),
    maybeLine('QR code', equipment.qr_code),
    maybeLine('Location', equipment.location_name || equipment.org_locations?.name),
    maybeLine('Department', equipment.department_name || equipment.departments?.name),
    maybeLine('Area', equipment.area_name || equipment.areas?.name),
  ])
}

function assetLines(record) {
  const hierarchy = hierarchyLines(record?.asset_hierarchy)
  const equipment = equipmentLines(record?.equipment)
  if (!hierarchy.length) return equipment
  const labels = new Set(hierarchy.map(([label]) => String(label).toLowerCase()))
  const extras = equipment.filter(([label]) => {
    const key = String(label).toLowerCase()
    if (key === 'qr code') return true
    if (labels.has(key)) return false
    if ((key === 'asset' || key === 'equipment') && (
      labels.has('asset name') || labels.has('asset')
      || labels.has('equipment name') || labels.has('equipment')
    )) return false
    if (key === 'code' && (
      labels.has('asset code') || labels.has('equipment code') || labels.has('code')
    )) return false
    return true
  })
  return [...extras, ...hierarchy]
}

function workRequestSections(request) {
  if (!request) return []
  const jobNature = request.job_nature
    || request.job_nature_label
    || (request.is_breakdown ? 'Breakdown' : '')
  const technicians = (request.assigned_technicians || [])
    .map((row) => [row.name, row.emp_id && `(${row.emp_id})`].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ')

  return [
    section('Work request', [
      line('Request number', request.request_number),
      line('Status', prettyStatus(request.status)),
      maybeLine('Execution status', prettyStatus(request.execution_status)),
      maybeLine('Priority', prettyStatus(request.priority)),
      maybeLine('Request type', prettyStatus(request.request_type)),
      maybeLine('Job nature', jobNature),
      maybeLine('Breakdown', request.is_breakdown == null ? '' : request.is_breakdown),
      maybeLine('Request date', request.request_date || request.created_at),
      maybeLine('From department', request.order_from?.name),
      maybeLine('To department', request.order_to?.name),
      maybeLine('Requested by', personName(request.requester)),
      maybeLine('Approved by', personName(request.approver)),
      maybeLine('Short description', request.short_description),
      maybeLine('Problem description', request.problem_description),
      maybeLine('Remarks', request.remarks),
      maybeLine('Assigned technicians', technicians),
    ]),
    section('Asset information', assetLines(request)),
    section('Request form fields', [
      ...layoutFieldLines(request.layout_fields),
      ...layoutFieldLines(request.breakdown_fields),
    ]),
    section('Request attachments', [
      maybeLine('Files', attachmentNames(request.attachments)),
    ]),
    section('Request progress', timelineLines(request.timeline)),
  ].filter(Boolean)
}

function workOrderSections(order, { includeAsset = true, statuses = [], companyCurrency = '' } = {}) {
  if (!order) return []
  const assignees = (order.assignees || [])
    .map((row) => [row.name, row.emp_id && `(${row.emp_id})`].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ')
  const progress = resolveProgressPercent(order, statuses)
  const source = SOURCE_LABELS[order.source_type] || prettyLabel(order.source_type)

  return [
    section('Work order', [
      line(
        isScheduledWorkOrder(order) ? 'SCWO number' : 'WO number',
        displayWorkOrderNumber(order) || order.wo_number,
      ),
      line('Status', prettyStatus(order.status)),
      line('Progress', `${progress}%`),
      maybeLine('Priority', prettyStatus(order.priority)),
      maybeLine('Source', source),
      maybeLine('Job nature', order.job_nature || (order.is_breakdown ? 'Breakdown' : '')),
      maybeLine('Work center', order.work_center),
      maybeLine('Location', order.assigned_location?.name),
      maybeLine('Department', order.assigned_department?.name),
      maybeLine('Assignees', assignees),
      maybeLine('Created by', personName(order.creator)),
      maybeLine('Created at', order.created_at),
      maybeLine('Planned start', order.planned_start_at),
      maybeLine('Planned end', order.planned_end_at),
      maybeLine('Scheduled at', order.scheduled_at),
      maybeLine('Short description', order.short_description || order.summary),
      maybeLine('Problem', order.problem_description),
      maybeLine('Special instructions', order.special_instructions),
    ]),
    includeAsset ? section('Work order asset information', assetLines(order)) : null,
    permitSections(order),
    section('Work execution', [
      line('Work start', order.work_start_at),
      line('Work end', order.work_end_at),
      line('Labour count', order.labour_count),
      maybeLine(
        'Vendor expense',
        formatCurrencyAmount(
          order.vendor_expense,
          resolveVendorCurrency(order.vendor_currency, companyCurrency),
        ),
      ),
      maybeLine('Breakdown start', order.breakdown_start_at),
      maybeLine('Breakdown end', order.breakdown_end_at),
      maybeLine('Breakdown duration (hours)', order.breakdown_duration_hours),
    ]),
    ...dailyLogSections(order.daily_logs),
    (() => {
      const table = materialTable(
        parseMaterialRows(order.material_summary).length
          ? order.material_summary
          : order.material_consumed,
      )
      return table ? { heading: 'Materials consumed (all days)', lines: [], table } : null
    })(),
    // When day snapshots exist they are the source of truth for docs + checklist.
    (Array.isArray(order.daily_logs) && order.daily_logs.some((log) => (
      log.field_snapshot && Object.keys(log.field_snapshot).length
    )))
      ? null
      : section('Maintenance documentation', [
        line('Detailed job description', order.job_description),
        line('Root cause analysis', order.root_cause),
        line('Action taken', order.action_taken),
        maybeLine('Special tools used', order.special_tools_used),
        maybeLine('Safety precautions', order.safety_precautions),
        maybeLine("Do's and don'ts", formatDosDonts(order.dos_and_donts)),
        maybeLine('Lessons learned', order.lessons_learned),
        maybeLine('Remarks', order.execution_remarks),
        maybeLine('Technician photos & files', attachmentNames(order.execution_attachments || order.attachments)),
      ]),
    section('Supervisor verification', [
      maybeLine('Verification remarks', order.verification_remarks),
    ]),
    section('Attachments', [
      maybeLine('Technician photos & files', attachmentNames(order.execution_attachments || order.attachments)),
    ]),
    section('Work order progress', timelineLines(order.timeline)),
  ].filter(Boolean)
}

function drawLetterhead(doc, letterhead) {
  const margin = doc.page.margins.left
  const width = doc.page.width - margin * 2
  const top = doc.y
  const logoSize = 58
  let logoImage = null
  if (letterhead?.logo) {
    try {
      logoImage = doc.openImage(letterhead.logo)
    } catch {
      logoImage = null
    }
  }
  const hasLogo = Boolean(logoImage)
  const textX = margin + (hasLogo ? logoSize + 14 : 0)
  const textW = width - (textX - margin)

  if (hasLogo) {
    try {
      doc.image(logoImage, margin, top, {
        fit: [logoSize, logoSize],
        align: 'center',
        valign: 'center',
      })
    } catch {
      // unsupported image type
    }
  }

  doc.font('Helvetica-Bold').fontSize(15).fillColor('#111827')
  doc.text(letterhead?.name || 'Company', textX, top, { width: textW })
  doc.font('Helvetica').fontSize(9).fillColor('#374151')
  const contact = [
    letterhead?.phone ? `Phone: ${letterhead.phone}` : '',
    letterhead?.email ? `Email: ${letterhead.email}` : '',
  ].filter(Boolean).join('    ')
  const details = [letterhead?.address, contact, letterhead?.website].filter((line) => String(line || '').trim())
  for (const line of details) {
    doc.text(line, { width: textW })
  }

  const bottom = Math.max(doc.y, top + (hasLogo ? logoSize : 0))
  doc.save()
  doc.moveTo(margin, bottom + 10).lineTo(margin + width, bottom + 10).lineWidth(1).strokeColor('#D1D5DB').stroke()
  doc.restore()
  doc.x = margin
  doc.y = bottom + 20
}

function ensureSpace(doc, needed) {
  const bottom = doc.page.height - doc.page.margins.bottom
  if (doc.y + needed > bottom) {
    doc.addPage()
  }
}

function writeField(doc, label, value) {
  const margin = doc.page.margins.left
  const width = doc.page.width - margin * 2
  const labelW = 150
  const gap = 10
  const valueW = width - labelW - gap
  const text = displayText(value)
  doc.font('Helvetica').fontSize(9)
  const height = Math.max(
    doc.heightOfString(String(label || ''), { width: labelW }),
    doc.heightOfString(text, { width: valueW }),
    12,
  ) + 5
  ensureSpace(doc, height)
  const y = doc.y
  doc.font('Helvetica').fontSize(8).fillColor('#6B7280').text(String(label || ''), margin, y, { width: labelW })
  doc.font('Helvetica').fontSize(9).fillColor('#111827').text(text, margin + labelW + gap, y, { width: valueW })
  doc.x = margin
  doc.y = y + height
}

function cellHeight(doc, text, width, { bold = false, size = 8 } = {}) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size)
  return Math.max(doc.heightOfString(String(text || '—'), { width: Math.max(width - 16, 12) }) + 12, 22)
}

function writeTable(doc, table) {
  const margin = doc.page.margins.left
  const width = doc.page.width - margin * 2
  const cols = (table.columns || []).map((col) => ({
    ...col,
    width: width * (col.width || 0),
  }))
  if (!cols.length) return

  const headerH = 22
  const border = '#B8BEC8'
  const drawGrid = (y, h) => {
    doc.save()
    doc.lineWidth(0.5).strokeColor(border).rect(margin, y, width, h).stroke()
    let x = margin
    for (const col of cols.slice(0, -1)) {
      x += col.width
      doc.moveTo(x, y).lineTo(x, y + h).stroke()
    }
    doc.restore()
  }

  const drawHeader = () => {
    ensureSpace(doc, headerH + 28)
    const y = doc.y
    doc.save()
    doc.rect(margin, y, width, headerH).fillColor('#E5E7EB').fill()
    doc.restore()
    drawGrid(y, headerH)
    let x = margin
    for (const col of cols) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827')
      doc.text(col.label, x + 8, y + 7, {
        width: col.width - 16,
        align: col.align || 'left',
        lineBreak: false,
        ellipsis: true,
      })
      x += col.width
    }
    doc.x = margin
    doc.y = y + headerH
  }

  if (table.title) {
    const titleH = 22
    ensureSpace(doc, titleH + headerH + 40)
    const y = doc.y
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827')
    doc.text(String(table.title), margin, y + 6, { width, lineBreak: false, ellipsis: true })
    doc.x = margin
    doc.y = y + titleH
  }

  drawHeader()
  for (const row of table.rows || []) {
    const heights = cols.map((col) => cellHeight(doc, displayText(row[col.key]), col.width))
    const rowH = Math.max(...heights)
    const bottom = doc.page.height - doc.page.margins.bottom
    if (doc.y + rowH > bottom) {
      doc.addPage()
      drawHeader()
    }
    const y = doc.y
    drawGrid(y, rowH)
    let x = margin
    for (const col of cols) {
      const text = displayText(row[col.key])
      doc.font('Helvetica').fontSize(8).fillColor('#111827')
      const textH = doc.heightOfString(text, { width: col.width - 16 })
      doc.text(text, x + 8, y + Math.max((rowH - textH) / 2, 4), {
        width: col.width - 16,
        align: col.align || 'left',
      })
      x += col.width
    }
    doc.x = margin
    doc.y = y + rowH
  }
}

function writePdf(res, { title, filename, sections, letterhead }) {
  const doc = new PDFDocument({ margin: 48, size: 'A4', bufferPages: true })
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  doc.pipe(res)
  const drawPageHeader = () => {
    drawLetterhead(doc, letterhead)
    doc.fillColor('#6B7280').font('Helvetica').fontSize(9)
      .text(title, doc.page.margins.left, doc.y, { width: doc.page.width - doc.page.margins.left * 2 })
    doc.moveDown(0.8)
  }
  // Every page repeats the same letterhead and document title.
  doc.on('pageAdded', drawPageHeader)
  drawPageHeader()
  const margin = doc.page.margins.left
  const width = doc.page.width - margin * 2
  for (const item of sections || []) {
    const tables = (item?.tables || (item?.table ? [item.table] : []))
      .filter((table) => table?.rows?.length)
    const hasLines = Boolean(item?.lines?.length)
    const hasTable = tables.length > 0
    if (!item?.heading || (!hasLines && !hasTable)) continue
    if (item.pageBreakBefore) {
      doc.addPage()
    }
    ensureSpace(doc, 40)
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#111827').text(item.heading, margin, doc.y, { width })
    doc.moveDown(0.6)
    for (const [label, value] of item.lines || []) {
      writeField(doc, label, value)
    }
    tables.forEach((table, index) => {
      if (index === 0 && hasLines) doc.moveDown(0.2)
      if (index > 0) doc.moveDown(0.5)
      writeTable(doc, table)
    })
    doc.moveDown(0.35)
  }
  drawPageFooters(doc)
  doc.end()
}

/** Thin rule and "Page X of Y" on every page; written after layout so the total is known. */
function drawPageFooters(doc) {
  const range = doc.bufferedPageRange()
  const margin = doc.page.margins.left
  const width = doc.page.width - margin * 2
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i)
    const bottomMargin = doc.page.margins.bottom
    doc.page.margins.bottom = 0 // keep footer text from triggering a new page
    const y = doc.page.height - 40
    doc.save()
    doc.moveTo(margin, y).lineTo(margin + width, y).lineWidth(0.5).strokeColor('#D1D5DB').stroke()
    doc.restore()
    doc.font('Helvetica').fontSize(8).fillColor('#6B7280')
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, margin, y + 8, {
      width,
      align: 'right',
      lineBreak: false,
    })
    doc.page.margins.bottom = bottomMargin
  }
}

function fieldLines(row, keys) {
  return keys
    .filter((key) => row && Object.prototype.hasOwnProperty.call(row, key))
    .map((key) => [prettyLabel(key), row[key]])
}

async function loadNamed(table, id, select = 'id, name') {
  if (!id) return null
  const { data, error } = await supabaseAdmin
    .from(table)
    .select(select)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data || null
}

async function loadWorkOrderRecord(orgId, id, { requireCompleted = false } = {}) {
  const { data, error } = await supabaseAdmin
    .from('manual_work_orders')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  if (requireCompleted && !isCompletedStatus(data.status)) {
    throw httpError('The report is available after this work order is completed.', 409)
  }
  if (requireCompleted && data.source_type === 'preventive_maintenance') {
    const saved = data.checklist_values && Object.keys(data.checklist_values).length > 0
    if (!saved) {
      throw httpError('The history PDF is available after the inspection checklist is saved and the work order is completed or closed.', 409)
    }
  }

  const [assigneeResult, creator, location, department, equipment, timeline, daily] = await Promise.all([
    supabaseAdmin
      .from('manual_work_order_assignees')
      .select('employee_id, org_employees(id, name, emp_id)')
      .eq('org_id', orgId)
      .eq('work_order_id', id),
    data.created_by
      ? supabaseAdmin.from('profiles').select('id, email, full_name').eq('id', data.created_by).maybeSingle()
      : Promise.resolve({ data: null }),
    loadNamed('org_locations', data.assigned_location_id, 'id, name, code'),
    loadNamed('departments', data.assigned_department_id, 'id, name'),
    data.equipment_id
      ? loadNamed(
        'equipment',
        data.equipment_id,
        'id, name, code, qr_code, areas(name), departments(name), org_locations(name)',
      )
      : Promise.resolve(null),
    loadWorkOrderTimeline(orgId, id).catch(() => []),
    listWorkOrderDailyLogs(orgId, id).catch(() => ({ logs: [], material_summary: [] })),
  ])

  if (assigneeResult.error) throw assigneeResult.error

  return {
    ...data,
    wo_number: displayWorkOrderNumber(data) || data.wo_number,
    assignees: (assigneeResult.data || []).map((link) => link.org_employees).filter(Boolean),
    creator: creator.data
      ? {
        ...creator.data,
        display_name: creator.data.full_name || creator.data.email || null,
      }
      : null,
    assigned_location: location,
    assigned_department: department,
    equipment: equipment
      ? {
        ...equipment,
        area_name: equipment.areas?.name || null,
        department_name: equipment.departments?.name || null,
        location_name: equipment.org_locations?.name || null,
      }
      : null,
    timeline,
    daily_logs: daily.logs || [],
    material_summary: daily.material_summary || [],
  }
}

async function loadWorkRequestRecord(orgId, id) {
  const request = await getWorkRequestById(orgId, id)
  if (!request) throw httpError('Work request not found.', 404)
  return request
}

async function loadWorkOrderDocument(orgId, id) {
  const order = await loadWorkOrderRecord(orgId, id, { requireCompleted: true })
  if (!order) throw httpError('Work order not found.', 404)

  let request = null
  if (order.work_request_id) {
    try {
      request = await getWorkRequestById(orgId, order.work_request_id)
    } catch {
      request = null
    }
  }

  const [woStatuses, companyCurrency] = await Promise.all([
    listOrgStatuses(orgId, 'work_order', { includeInactive: true }),
    loadOrgCurrency(orgId),
  ])

  return {
    title: order.wo_number || 'Work order',
    filename: `${order.wo_number || 'work-order'}.pdf`,
    sections: workOrderPdfSections(request, order, {
      includeAsset: !request,
      statuses: woStatuses,
      companyCurrency,
    }),
  }
}

async function loadWorkOrderChecklistAnnexure(orgId, id) {
  const order = await loadWorkOrderRecord(orgId, id, { requireCompleted: true })
  if (!order) throw httpError('Work order not found.', 404)
  if (order.source_type !== 'preventive_maintenance') {
    throw httpError('Checklist annexure is only available for preventive maintenance work orders.', 404)
  }
  return buildWorkOrderChecklistAnnexureDocument(order)
}

async function loadOrgCurrency(orgId) {
  const { data, error } = await supabaseAdmin
    .from('organizations')
    .select('currency')
    .eq('id', orgId)
    .maybeSingle()
  if (error) throw error
  return data?.currency || ''
}

async function loadWorkRequestDocument(orgId, id) {
  const request = await loadWorkRequestRecord(orgId, id)
  const linkedId = request.manual_work_order_id || request.linked_work_order?.id
  let order = null
  if (linkedId) {
    order = await loadWorkOrderRecord(orgId, linkedId).catch(() => null)
  }

  const completed = isCompletedStatus(request.execution_status)
    || isCompletedStatus(request.status)
    || isCompletedStatus(order?.status)
  if (!completed) {
    throw httpError('The report is available after this work request is completed.', 409)
  }

  const [woStatuses, companyCurrency] = await Promise.all([
    order ? listOrgStatuses(orgId, 'work_order', { includeInactive: true }) : Promise.resolve([]),
    loadOrgCurrency(orgId),
  ])

  return {
    title: request.request_number || 'Work request',
    filename: `${request.request_number || 'work-request'}.pdf`,
    sections: [
      ...workRequestSections(request),
      ...workOrderSections(order, { includeAsset: !request, statuses: woStatuses, companyCurrency }),
      ...checklistSections(request, order),
    ],
  }
}

async function loadSimple(orgId, table, id, titleKey, filename, keys) {
  const { data, error } = await supabaseAdmin
    .from(table)
    .select('*')
    .eq('org_id', orgId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw httpError('Record not found.', 404)
  return {
    title: data[titleKey] || filename,
    filename: `${filename}.pdf`,
    sections: [{ heading: 'Record', lines: fieldLines(data, keys) }],
  }
}

async function loadChecklistDocument(orgId, id) {
  const template = await getChecklistTemplate(orgId, id)
  const safeName = String(template.name || 'checklist').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')
  return {
    title: template.name || 'Checklist',
    filename: `${safeName || 'checklist'}.pdf`,
    sections: checklistTemplateSections(template),
  }
}

async function withLetterhead(orgId, document) {
  const letterhead = await loadOrgLetterhead(orgId)
  return { ...document, letterhead }
}

async function buildRecordDocument(orgId, moduleKey, id) {
  if (moduleKey === 'work_order') return loadWorkOrderDocument(orgId, id)
  if (moduleKey === 'work_request') return loadWorkRequestDocument(orgId, id)
  if (moduleKey === 'task') {
    return loadSimple(orgId, 'tasks', id, 'title', 'task', ['task_number', 'title', 'status_id', 'short_description', 'detailed_description', 'due_date', 'created_at'])
  }
  if (moduleKey === 'warranty') {
    return loadSimple(orgId, 'warranties', id, 'serial_number', 'warranty', ['serial_number', 'vendor', 'contact_name', 'contact_email', 'warranty_start', 'warranty_end', 'expiry_notification_days'])
  }
  if (moduleKey === 'pm_plan') {
    return loadSimple(orgId, 'pm_plans', id, 'name', 'pm-plan', ['plan_number', 'name', 'status', 'schedule_type', 'every_n', 'start_date', 'end_date', 'next_due_at'])
  }
  if (moduleKey === 'location') return loadSimple(orgId, 'org_locations', id, 'name', 'location', ['name', 'code', 'city', 'state', 'country', 'is_active'])
  if (moduleKey === 'department') return loadSimple(orgId, 'departments', id, 'name', 'department', ['name', 'code', 'description', 'is_active'])
  if (moduleKey === 'employee') return loadSimple(orgId, 'org_employees', id, 'name', 'employee', ['emp_id', 'name', 'email', 'mobile', 'is_active'])
  if (moduleKey === 'equipment') return loadSimple(orgId, 'equipment', id, 'name', 'equipment', ['name', 'code', 'status'])
  if (moduleKey === 'vendor') return loadSimple(orgId, 'vendors', id, 'name', 'vendor', ['vendor_code', 'name', 'contact_person', 'email', 'mobile', 'city'])
  if (moduleKey === 'area') return loadSimple(orgId, 'areas', id, 'name', 'area', ['name', 'code', 'is_active'])
  if (moduleKey === 'work_center') return loadSimple(orgId, 'work_centers', id, 'name', 'work-center', ['name', 'code', 'description', 'is_active'])
  if (moduleKey === 'checklist') return loadChecklistDocument(orgId, id)
  if (moduleKey === 'org_status') return loadSimple(orgId, 'org_statuses', id, 'name', 'status', ['name', 'key', 'entity_type', 'is_active'])
  throw httpError('This record cannot be exported.', 404)
}

export async function buildRecordPdf(orgId, moduleKey, id) {
  return withLetterhead(orgId, await buildRecordDocument(orgId, moduleKey, id))
}

export async function buildWorkOrderChecklistAnnexurePdf(orgId, id) {
  return withLetterhead(orgId, await loadWorkOrderChecklistAnnexure(orgId, id))
}

export function sendRecordPdf(res, document) {
  writePdf(res, document)
}
