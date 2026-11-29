import { supabaseAdmin } from '../services/supabase.js'
import { loadOrgFields } from './equipmentFieldService.js'
import { listEquipment, getEquipmentDetail, deriveEquipmentIdentity, hierarchyParentFields } from './equipmentService.js'
import {
  notifyUser,
  notifyUsers,
  notifyEmployees,
  notifyByModule,
  resolveModuleRecipientIds,
  resolveDepartmentRecipientIds,
} from '../services/notifications.js'
import { mergeRecipientIds } from './notificationRecipients.js'
import { buildManualWorkOrderFormSchema } from './manualWorkOrderForm.js'
import {
  applyIlikeSearch,
  applyMappedFilters,
  applyMappedSort,
  applyStatusSelection,
  ilikePattern,
  listEnvelope,
  restrictToIds,
} from './listQuery.js'
import { countStatusesViaRpc } from './statusCounts.js'
import { applyWorkRequestDisplayStatusFilter } from './workRequestStatusFilter.js'
import { workRequestEffectiveStatusKeyFromColumns } from './workRequestStatusLabel.js'
import { createTtlCache } from './ttlCache.js'
import { loadTimelineActors } from './timelineActors.js'
import { getSignedUrls } from './signedUrlCache.js'
import {
  generateWorkOrderNumber,
  addWorkOrderTimelineEvent,
  formatTechnicianAssignmentMessage,
  recordTechnicianAssignment,
  addWorkOrderAuditEntry,
  mapRequestTypeToSource,
  assigneeIdsForUserSelfRequest,
} from './workOrderService.js'
import { clipDynamicFieldValues, clipTrimmedToLimit, getTextFieldLimitsMap } from './textFieldLimits.js'
import { isMissingDisabledModulesColumn, isProductModuleEnabled, normalizeDisabledModules } from './orgModules.js'
import { loadModuleApprovals } from './moduleApprovals.js'
import {
  loadRuntimeFormLayout,
  listFormFieldValues,
  loadOrgCatalogFields,
  attachFormFieldValueMaps,
  fillWorkRequestShortDescriptions,
} from './orgFormLayouts.js'
import { shouldRequire, systemId, parseLayoutId } from './formLayoutIds.js'
import { getMasterSource } from './formFieldSources.js'
import { assertChecklistForForm, snapshotChecklistTemplate } from './checklistService.js'
import { normalizeOptions } from './formOptionRules.js'
import { REQUEST_TYPE_OPTIONS } from './systemFieldFallback.js'
import {
  assignedStatusForTechnicians,
  assertChecklistSelected,
  maybePromoteAssignedToAccepted,
  shouldSkipTechnicianAcceptance,
} from './formSkips.js'
import { workOrderFormIdForSource } from './workOrderForms.js'
import {
  enforceWorkRecordClone,
  toWorkRequestCloneComparable,
  WORK_REQUEST_CLONE_COMPARE_KEYS,
  WORK_REQUEST_CLONE_UNIQUE_KEYS,
} from './workRecordClone.js'
import {
  resolveJobNatureChoiceList,
  resolveWorkCenterChoiceList,
} from './formFieldMasters.js'
import {
  findJobNatureField,
  isBreakdownJobNature,
  jobNatureOptionsFromField,
  resolveJobNatureField,
} from './jobNatureField.js'
import {
  breakdownFlagForJobNature,
  diffWorkRequestFields,
  formatChangeMessage,
  resolveAssignmentNatureChange,
  resolveWorkRequestEditMode,
} from './workRequestEditRules.js'
import {
  ACTIVE_REPAIR_HOURS_FIELD_ID,
  OPERATIONAL_BREAKDOWN_HOURS_FIELD_ID,
} from '../shared/workOrderReliabilityFields.js'

export {
  findJobNatureField,
  isBreakdownJobNature,
  jobNatureOptionsFromField,
  resolveJobNatureField,
}

async function loadOrgDisabledModules(orgId) {
  const { data, error } = await supabaseAdmin
    .from('organizations')
    .select('disabled_modules')
    .eq('id', orgId)
    .maybeSingle()
  if (error && isMissingDisabledModulesColumn(error)) return []
  if (error) throw error
  return normalizeDisabledModules(data?.disabled_modules)
}

async function assertWorkOrdersEnabled(orgId) {
  const disabledModules = await loadOrgDisabledModules(orgId)
  if (isProductModuleEnabled(disabledModules, 'work_orders')) return
  const err = new Error('Work Orders is not enabled for this organization.')
  err.status = 400
  throw err
}

export async function getEmployeeByProfile(orgId, profileId, { email = null } = {}) {
  if (!profileId && !email) return null

  if (profileId) {
    const { data: byProfile, error: profileError } = await supabaseAdmin
      .from('org_employees')
      .select('id, name, emp_id, email, department_id, location_id, profile_id')
      .eq('org_id', orgId)
      .eq('profile_id', profileId)
      .eq('is_active', true)
      .maybeSingle()

    if (profileError) throw profileError
    if (byProfile) return byProfile
  }

  const normalizedEmail = email?.trim()
  if (!normalizedEmail) return null

  const { data: byEmail, error: emailError } = await supabaseAdmin
    .from('org_employees')
    .select('id, name, emp_id, email, department_id, location_id, profile_id')
    .eq('org_id', orgId)
    .ilike('email', normalizedEmail)
    .eq('is_active', true)
    .maybeSingle()

  if (emailError) throw emailError
  return byEmail || null
}

function sanitizeTimelineAttachments(list) {
  return (Array.isArray(list) ? list : []).map((file) => {
    if (!file || typeof file !== 'object') return null
    const path = file.path || file.url || ''
    const name = file.name || file.file_name || ''
    if (!path && !name) return null
    return {
      path: path || null,
      url: file.url || null,
      name: name || 'file',
      size: Number.isFinite(Number(file.size)) ? Number(file.size) : null,
      mime_type: file.mime_type || file.type || '',
      bucket: file.bucket || null,
    }
  }).filter(Boolean)
}

async function addTimelineEvent(orgId, workRequestId, eventType, message, actorId, metadata = {}) {
  const { error } = await supabaseAdmin.from('work_request_timeline').insert({
    org_id: orgId,
    work_request_id: workRequestId,
    event_type: eventType,
    message,
    actor_id: actorId,
    metadata,
  })
  if (error) throw error
}

const WR_INBOX_MODULES = [
  ['work_request_incoming', 'read'],
  ['work_request_approve', 'update'],
  ['work_request_all', 'read'],
]

async function workRequestNotifyScope(orgId, { orderToId, equipmentId } = {}) {
  let locationId = null
  if (equipmentId) {
    const { data } = await supabaseAdmin
      .from('equipment')
      .select('location_id')
      .eq('id', equipmentId)
      .maybeSingle()
    locationId = data?.location_id || null
  }
  if (!locationId && orderToId) {
    const { data } = await supabaseAdmin
      .from('departments')
      .select('location_id')
      .eq('id', orderToId)
      .maybeSingle()
    locationId = data?.location_id || null
  }
  return { departmentId: orderToId || null, locationId }
}

async function notifyWorkRequestInbox(orgId, wr, payload) {
  const scope = await workRequestNotifyScope(orgId, {
    orderToId: wr.order_to_department_id,
    equipmentId: wr.equipment_id,
  })
  await notifyByModule(orgId, WR_INBOX_MODULES, payload, {
    ...scope,
    excludeTechnicianRoles: true,
  })
}

/**
 * Tell the whole "order to" department (technicians included) that a work order was
 * generated from a request: in-app + push + email, one notification per person.
 *
 * - `includeInbox` also reaches approvers / request-inbox users outside the department.
 * - The actor, and anyone in `excludeUserIds` / `excludeEmployeeIds`, are skipped because
 *   they already get a more specific notification (e.g. "Work order assigned").
 */
async function notifyWorkOrderGenerated(orgId, wr, {
  workOrder,
  woNumber,
  actorId = null,
  includeInbox = false,
  excludeUserIds = [],
  excludeEmployeeIds = [],
} = {}) {
  const departmentIds = await resolveDepartmentRecipientIds(
    orgId,
    [wr.order_to_department_id],
    { excludeEmployeeIds },
  )
  let inboxIds = []
  if (includeInbox) {
    const scope = await workRequestNotifyScope(orgId, {
      orderToId: wr.order_to_department_id,
      equipmentId: wr.equipment_id,
    })
    inboxIds = await resolveModuleRecipientIds(orgId, WR_INBOX_MODULES, {
      ...scope,
      excludeTechnicianRoles: true,
    })
  }
  const recipients = mergeRecipientIds([departmentIds, inboxIds], {
    excludeUserIds: [actorId, ...excludeUserIds],
  })
  if (!recipients.length) return
  await notifyUsers(recipients, {
    title: 'Work order generated',
    body: `${wr.request_number} → ${woNumber}`,
    data: {
      work_request_id: wr.id,
      work_order_id: workOrder.id,
      type: 'work_order_generated',
      actor_id: actorId,
    },
    url: '/',
  })
}

function formatSeqDate(date = new Date()) {
  const yy = String(date.getUTCFullYear()).slice(-2)
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(date.getUTCDate()).padStart(2, '0')
  return { label: `${yy}${mm}${dd}`, iso: date.toISOString().slice(0, 10) }
}

export async function generateWorkRequestNumber(orgId, orderToDepartmentId) {
  const { data: dept, error: deptError } = await supabaseAdmin
    .from('departments')
    .select('code')
    .eq('org_id', orgId)
    .eq('id', orderToDepartmentId)
    .maybeSingle()

  if (deptError) throw deptError
  const code = String(dept?.code || 'GEN')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'GEN'

  const { label, iso } = formatSeqDate()

  const { data: existing, error: readError } = await supabaseAdmin
    .from('work_request_daily_sequences')
    .select('last_number')
    .eq('org_id', orgId)
    .eq('department_id', orderToDepartmentId)
    .eq('seq_date', iso)
    .maybeSingle()

  if (readError) throw readError

  const next = (existing?.last_number || 0) + 1

  const { error: upsertError } = await supabaseAdmin
    .from('work_request_daily_sequences')
    .upsert(
      {
        org_id: orgId,
        department_id: orderToDepartmentId,
        seq_date: iso,
        last_number: next,
      },
      { onConflict: 'org_id,department_id,seq_date' },
    )

  if (upsertError) throw upsertError

  return `WR-${code}-${label}-${String(next).padStart(4, '0')}`
}

function hierarchyStepText(item) {
  if (!item) return ''
  if (item.value_text) return String(item.value_text).trim()
  if (Array.isArray(item.value_json?.values)) {
    return item.value_json.values.map((value) => String(value ?? '').trim()).filter(Boolean).join(', ')
  }
  return ''
}

export async function buildAssetHierarchy(orgId, equipmentId) {
  if (!equipmentId) return []
  const detail = await getEquipmentDetail(orgId, equipmentId)
  if (!detail) return []

  const fields = await loadOrgFields(orgId)
  const chain = hierarchyParentFields(fields)
  const byId = new Map()
  for (const item of detail.field_values || []) {
    if (item?.field_id) byId.set(item.field_id, item)
  }
  if (!byId.size) {
    const fieldById = new Map(fields.map((field) => [field.id, field]))
    for (const val of detail.values || []) {
      const field = fieldById.get(val.field_id)
      if (!field || field.kind === 'section' || field.kind === 'child') continue
      byId.set(val.field_id, {
        field_id: val.field_id,
        field_name: field.name,
        field_type: field.field_type,
        value_text: val.value_text,
        value_json: val.value_json,
      })
    }
  }

  const path = []
  const seenNames = new Set()
  for (const field of chain) {
    if (field.field_type === 'image' || field.field_type === 'file') continue
    const name = String(field.name || '').trim()
    const text = hierarchyStepText(byId.get(field.id))
    if (!name || !text) continue
    const key = name.toLowerCase()
    if (seenNames.has(key)) continue
    seenNames.add(key)
    path.push({ field_id: field.id, field_name: name, value: text })
  }
  return path
}

function departmentHeadRoleScore(employee) {
  const role = employee?.access_role?.name?.trim().toLowerCase() || ''
  if (!role) return 0
  if (role.includes('department head')) return 4
  if (role.includes('head') && !role.includes('location')) return 3
  if (role.includes('supervisor')) return 2
  if (role.includes('manager')) return 1
  return 0
}

function pickDepartmentHead(employees) {
  if (!employees?.length) return null
  const managedIds = new Set(employees.map((employee) => employee.manager_id).filter(Boolean))
  const ranked = employees.map((employee) => ({
    employee,
    score: departmentHeadRoleScore(employee) * 10 + (managedIds.has(employee.id) ? 1 : 0),
  }))
  ranked.sort((a, b) => b.score - a.score || String(a.employee.name || '').localeCompare(String(b.employee.name || '')))
  // Prefer a scored head; otherwise fall back to anyone listed as someone else's manager,
  // then the first active employee so the UI can still name who must approve.
  const best = ranked.find((row) => row.score > 0)
    || ranked.find((row) => managedIds.has(row.employee.id))
    || ranked[0]
  if (!best) return null
  const { id, name, photo_url, department_id, access_role, departments } = best.employee
  return {
    id,
    name,
    photo_url: photo_url || null,
    department_id: department_id || null,
    role: access_role?.name || (best.score > 0 ? null : 'Department head'),
    department: departments
      ? { id: departments.id, name: departments.name }
      : null,
  }
}

const PENDING_APPROVER_STATUSES = ['pending_approval', 'need_info', 'info_provided']

function pendingApproverDepartmentId(row) {
  return row?.order_to_department_id || row?.order_to?.id || null
}

function shapePendingApprover(head, department, photoUrls = new Map()) {
  if (head) {
    return {
      id: head.id,
      name: head.name,
      role: head.role || 'Department head',
      department: head.department || { id: department.id, name: department.name },
      department_name: head.department?.name || department.name,
      photo_url: head.photo_url,
      photo_signed_url: head.photo_url ? (photoUrls.get(head.photo_url) || null) : null,
    }
  }
  // Always surface who must approve — even when no employee matches the head heuristic.
  return {
    id: `dept-head-${department.id}`,
    name: `${department.name} department head`,
    role: 'Department head',
    department: { id: department.id, name: department.name },
    department_name: department.name,
    photo_url: null,
    photo_signed_url: null,
  }
}

async function loadPendingApproversByDepartment(orgId, rows) {
  const pendingRows = (rows || []).filter((row) => PENDING_APPROVER_STATUSES.includes(row?.status))
  const departmentIds = [...new Set(pendingRows.map(pendingApproverDepartmentId).filter(Boolean))]
  if (!departmentIds.length) return new Map()

  const { data: departments, error: deptError } = await supabaseAdmin
    .from('departments')
    .select('id, name, location_id, all_locations')
    .eq('org_id', orgId)
    .in('id', departmentIds)
  if (deptError) throw deptError

  const deptList = departments || []
  const heads = await loadDepartmentHeads(orgId, deptList, null)
  const photoPaths = [...heads.values()].map((head) => head.photo_url).filter(Boolean)
  const photoUrls = photoPaths.length
    ? await getSignedUrls('org-assets', photoPaths)
    : new Map()

  const byDepartment = new Map()
  for (const department of deptList) {
    byDepartment.set(
      department.id,
      [shapePendingApprover(heads.get(department.id) || null, department, photoUrls)],
    )
  }
  return byDepartment
}

async function attachPendingApprovers(orgId, rows) {
  if (!rows?.length) return rows || []
  const byDepartment = await loadPendingApproversByDepartment(orgId, rows)
  return rows.map((row) => {
    if (!PENDING_APPROVER_STATUSES.includes(row?.status)) {
      return { ...row, pending_approvers: [] }
    }
    const departmentId = pendingApproverDepartmentId(row)
    return {
      ...row,
      pending_approvers: departmentId ? (byDepartment.get(departmentId) || []) : [],
    }
  })
}

async function loadPendingApproversForRequest(orgId, row) {
  const [enriched] = await attachPendingApprovers(orgId, [row])
  return enriched?.pending_approvers || []
}

async function loadDepartmentHeads(orgId, departments, locationId) {
  const ids = (departments || []).map((department) => department.id).filter(Boolean)
  if (!ids.length) return new Map()

  const { data: employees, error } = await supabaseAdmin
    .from('org_employees')
    .select('id, name, photo_url, department_id, location_id, manager_id, access_role:access_role_id(id, name), departments(id, name)')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .in('department_id', ids)

  if (error) throw error

  const byDepartment = new Map()
  for (const employee of employees || []) {
    const department = departments.find((row) => row.id === employee.department_id)
    if (department?.all_locations && locationId && employee.location_id && employee.location_id !== locationId) {
      continue
    }
    const list = byDepartment.get(employee.department_id) || []
    list.push(employee)
    byDepartment.set(employee.department_id, list)
  }

  const heads = new Map()
  for (const [departmentId, list] of byDepartment) {
    const head = pickDepartmentHead(list)
    if (head) heads.set(departmentId, head)
  }
  return heads
}

async function loadDepartments(orgId, { locationId } = {}) {
  let query = supabaseAdmin
    .from('departments')
    .select('id, name, code, location_id, all_locations, is_active, org_locations!location_id(id, name)')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('name')

  if (locationId) {
    query = query.or(`location_id.eq.${locationId},all_locations.eq.true`)
  }

  const { data, error } = await query
  if (error) throw error

  const departments = data || []
  const heads = await loadDepartmentHeads(orgId, departments, locationId)
  return departments.map((department) => ({
    id: department.id,
    name: department.name,
    code: department.code,
    location_id: department.location_id,
    all_locations: Boolean(department.all_locations),
    location_name: department.all_locations
      ? 'All locations'
      : (department.org_locations?.name || null),
    head: heads.get(department.id) || null,
  }))
}

function buildAssetFieldSections(fields) {
  const active = (fields || []).filter((f) => f.is_active !== false)
  const sections = active
    .filter((f) => f.kind === 'section')
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))

  const parents = active.filter((f) => f.kind === 'parent')

  const mapField = (p) => ({
    id: p.id,
    name: p.name,
    field_type: p.field_type,
    is_required: Boolean(p.is_required),
    section_id: p.section_id,
    sort_order: p.sort_order ?? 0,
    dropdown_options: p.dropdown_options || [],
    option_bindings: p.option_bindings || [],
    depends_on_parent_id: p.depends_on_parent_id || null,
    depends_on_option: p.depends_on_option ?? null,
    depends_on_parent_name: p.depends_on_parent_name || null,
    depends_on_section_name: p.depends_on_section_name || null,
  })

  const built = sections.map((section) => ({
    id: section.id,
    name: section.name,
    fields: parents
      .filter((p) => p.section_id === section.id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
      .map(mapField),
  })).filter((s) => s.fields.length > 0)

  const inSection = new Set(built.flatMap((s) => s.fields.map((f) => f.id)))
  const orphans = parents
    .filter((p) => !inSection.has(p.id))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
    .map(mapField)

  if (orphans.length) {
    built.push({ id: 'other', name: 'Asset details', fields: orphans })
  }

  return built
}

function readEquipmentValue(row) {
  if (!row) return ''
  if (Array.isArray(row.value_json?.values)) {
    return row.value_json.values.map((v) => String(v).trim()).filter(Boolean).join(', ')
  }
  return String(row.value_text ?? '').trim()
}

/** Merge equipment.name / equipment.code into the first and last levels when missing. */
function enrichEquipmentCatalogValues(fields, equipmentRow, valuesByFieldId) {
  const values = { ...valuesByFieldId }
  const identity = deriveEquipmentIdentity(
    fields,
    Object.entries(values).map(([field_id, value_text]) => ({ field_id, value_text })),
  )
  if (identity.nameField && !values[identity.nameField.id] && equipmentRow.name) {
    values[identity.nameField.id] = equipmentRow.name
  }
  if (identity.codeField && !values[identity.codeField.id] && equipmentRow.code) {
    values[identity.codeField.id] = equipmentRow.code
  }

  return values
}

async function shapeEquipmentCatalog(orgId, equipment, fields = null) {
  if (!equipment.length) return []
  const orgFields = fields || await loadOrgFields(orgId)
  const ids = equipment.map((row) => row.id)
  const { data: valueRows, error } = await supabaseAdmin
    .from('equipment_values')
    .select('equipment_id, field_id, value_text, value_json')
    .eq('org_id', orgId)
    .in('equipment_id', ids)

  if (error) throw error

  const valuesByEquipment = new Map()
  for (const row of valueRows || []) {
    if (!valuesByEquipment.has(row.equipment_id)) {
      valuesByEquipment.set(row.equipment_id, {})
    }
    valuesByEquipment.get(row.equipment_id)[row.field_id] = readEquipmentValue(row)
  }

  return equipment.map((row) => {
    const raw = valuesByEquipment.get(row.id) || {}
    const values = enrichEquipmentCatalogValues(orgFields, row, raw)
    for (const item of row.field_values || []) {
      if (item?.field_id && item.value_text) values[item.field_id] = item.value_text
    }
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      location_id: row.location_id,
      department_id: row.department_id,
      area_id: row.area_id,
      area_name: row.areas?.name ?? row.area_name ?? null,
      location_name: row.org_locations?.name ?? row.location_name ?? null,
      qr_code: row.qr_code || null,
      image_signed_url: row.image_signed_url || null,
      values,
    }
  })
}

export async function listEquipmentCatalogForDepartment(orgId, departmentId, {
  search = null,
  limit = 500,
  offset = 0,
  locationId = null,
} = {}) {
  // Own-department only — do not pull other departments' assets via shared area names.
  const page = await listEquipment(orgId, {
    departmentId,
    locationId: locationId || null,
    search,
    limit,
    offset,
  })
  const equipment = (page.items || []).filter((row) => (
    !departmentId
    || String(row.department_id || '') === String(departmentId)
  ))

  const fields = await loadOrgFields(orgId)
  const sections = buildAssetFieldSections(fields)

  if (!equipment.length) {
    return { equipment: [], has_assets: false, total: 0, sections }
  }

  return {
    has_assets: true,
    equipment: await shapeEquipmentCatalog(orgId, equipment, fields),
    total: page.total || equipment.length,
    sections,
  }
}

/** Equipment picker catalog for PM plans: department and/or plant, plus asset field sections. */
export async function listEquipmentPickerCatalog(orgId, {
  departmentId = null,
  locationId = null,
  search = null,
  limit = 200,
} = {}) {
  const fields = await loadOrgFields(orgId)
  const sections = buildAssetFieldSections(fields)
  if (!departmentId && !locationId) {
    return { equipment: [], has_assets: false, total: 0, sections }
  }

  if (departmentId) {
    const catalog = await listEquipmentCatalogForDepartment(orgId, departmentId, {
      search,
      limit,
      locationId,
    })
    const { data: areaRows, error: areaError } = await supabaseAdmin
      .from('areas')
      .select('id, name, department_id, is_active')
      .eq('org_id', orgId)
      .eq('department_id', departmentId)
      .order('name')
    if (areaError) throw areaError
    const areas = (areaRows || [])
      .filter((row) => row.is_active !== false && row.name)
      .map((row) => ({ id: row.id, name: row.name }))
    return { ...catalog, sections, areas }
  }

  const page = await listEquipment(orgId, {
    locationId,
    search,
    limit,
    offset: 0,
  })
  const equipment = await shapeEquipmentCatalog(orgId, page.items || [], fields)
  return {
    has_assets: equipment.length > 0,
    equipment,
    total: page.total || equipment.length,
    sections,
  }
}

const DEFAULT_WORK_REQUEST_PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

function canonicalWorkRequestPriority(value, fallback = 'medium') {
  const raw = String(value || '').trim().toLowerCase()
  if (raw === 'high' || raw === 'medium' || raw === 'low') return raw
  const next = String(fallback || '').trim().toLowerCase()
  if (next === 'high' || next === 'medium' || next === 'low') return next
  return 'medium'
}

function isPriorityLayoutField(field) {
  const parsed = parseLayoutId(field?.id)
  const key = field?.bindKey || (parsed.kind === 'system' ? parsed.value : '')
  const label = String(field?.label || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  return key === 'priority' || label === 'priority' || label === 'jobpriority'
}

function priorityChoicesFromLayout(layout) {
  const fields = (layout?.fields || []).filter(isPriorityLayoutField)
  const field = fields.find((item) => normalizeOptions(item.options).length) || fields[0]
  const usable = []
  const seen = new Set()
  for (const item of normalizeOptions(field?.options)) {
    const valueKey = String(item.value || '').trim().toLowerCase()
    const labelKey = String(item.label || '').trim().toLowerCase()
    const canonical = ['high', 'medium', 'low'].includes(valueKey)
      ? valueKey
      : (['high', 'medium', 'low'].includes(labelKey) ? labelKey : '')
    if (!canonical || seen.has(canonical)) continue
    seen.add(canonical)
    usable.push({ value: canonical, label: item.label || DEFAULT_WORK_REQUEST_PRIORITIES.find((row) => row.value === canonical).label })
  }
  return usable.length ? usable : DEFAULT_WORK_REQUEST_PRIORITIES.map((item) => ({ ...item }))
}

async function syncWorkRequestPriorityField(orgId, workRequestId, priority) {
  const canonical = canonicalWorkRequestPriority(priority, '')
  if (!['high', 'medium', 'low'].includes(canonical)) return
  const layout = await loadRuntimeFormLayout(orgId, 'work_request.create')
  const fields = (layout?.fields || []).filter(isPriorityLayoutField)
  const field = fields.find((item) => normalizeOptions(item.options).length) || fields[0]
  if (!field?.id) return
  const option = normalizeOptions(field.options).find((item) => (
    canonicalWorkRequestPriority(item.value, '') === canonical
    || canonicalWorkRequestPriority(item.label, '') === canonical
  ))
  const stored = option?.label || option?.value || canonical
  const { error } = await supabaseAdmin
    .from('org_form_field_values')
    .upsert({
      org_id: orgId,
      form_id: 'work_request.create',
      record_id: workRequestId,
      field_id: field.id,
      value_json: stored,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'org_id,form_id,record_id,field_id' })
  if (error) throw error
}

export async function loadWorkRequestPriorityOptions(orgId) {
  try {
    const layout = await loadRuntimeFormLayout(orgId, 'work_request.create')
    return priorityChoicesFromLayout(layout)
  } catch {
    return DEFAULT_WORK_REQUEST_PRIORITIES.map((item) => ({ ...item }))
  }
}

export async function loadWorkRequestAssignmentOptions(orgId) {
  const [priorities, workCenterChoice] = await Promise.all([
    loadWorkRequestPriorityOptions(orgId),
    resolveWorkCenterChoiceList(orgId),
  ])
  return {
    priorities,
    work_centers: workCenterChoice.options,
  }
}

/** Only company / org admins may change Order From; others use their employee department. */
export function isOrderFromSelectable(isOrgAdmin) {
  return Boolean(isOrgAdmin)
}

export function resolveOrderFromDepartmentId({
  isOrgAdmin = false,
  employeeDepartmentId = null,
  requestedOrderFromId = null,
} = {}) {
  if (!isOrderFromSelectable(isOrgAdmin)) {
    return employeeDepartmentId || null
  }
  return requestedOrderFromId || employeeDepartmentId || null
}

export async function getWorkRequestFormContext(orgId, profileId, email, { isOrgAdmin = false } = {}) {
  const employee = await getEmployeeByProfile(orgId, profileId, { email })
  const orderFromSelectable = isOrderFromSelectable(isOrgAdmin)

  if (!employee?.department_id && !isOrgAdmin) {
    const err = new Error('Your account is not linked to a department. Contact your administrator.')
    err.status = 403
    throw err
  }

  const [departments, fromDeptResult, moduleApprovals] = await Promise.all([
    loadDepartments(orgId, {
      locationId: orderFromSelectable ? null : (employee?.location_id || null),
    }),
    employee?.department_id
      ? supabaseAdmin
        .from('departments')
        .select('id, name, code')
        .eq('id', employee.department_id)
        .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    loadModuleApprovals(orgId),
  ])

  if (fromDeptResult.error) throw fromDeptResult.error

  const [
    orgFields,
    maintenanceFormSchema,
    jobNatureField,
    jobNatureChoices,
    priorities,
  ] = await Promise.all([
    loadOrgFields(orgId),
    buildManualWorkOrderFormSchema(orgId),
    resolveJobNatureField(orgId),
    resolveJobNatureChoiceList(orgId),
    loadWorkRequestPriorityOptions(orgId),
  ])
  const assetSections = buildAssetFieldSections(orgFields)

  return {
    employee: employee
      ? {
        id: employee.id,
        name: employee.name,
        department_id: employee.department_id,
        location_id: employee.location_id,
      }
      : null,
    order_from_department: fromDeptResult.data,
    order_from_selectable: orderFromSelectable,
    departments,
    inter_department_approval_required: moduleApprovals.work_request !== false,
    asset_sections: assetSections,
    maintenance_form_schema: maintenanceFormSchema,
    job_nature_field: jobNatureField
      ? {
        id: jobNatureField.id,
        name: jobNatureField.name,
        is_required: Boolean(jobNatureField.is_required),
      }
      : null,
    job_natures: jobNatureChoices,
    request_types: REQUEST_TYPE_OPTIONS,
    priorities,
  }
}

export async function listEquipmentForDepartment(orgId, departmentId, { search = null } = {}) {
  const page = await listEquipment(orgId, {
    departmentId,
    search,
    limit: 100,
    offset: 0,
  })
  return page.items || []
}

function resolveInitialStatus(requestType, interApprovalRequired) {
  if (requestType === 'inter_department' && interApprovalRequired) {
    return 'pending_approval'
  }
  return 'submitted'
}

const APPROVABLE_STATUSES = ['submitted', 'pending_approval', 'need_info', 'info_provided']

async function getWorkOrderForRequest(orgId, workRequestId) {
  const { data, error } = await supabaseAdmin
    .from('manual_work_orders')
    .select('*')
    .eq('org_id', orgId)
    .eq('work_request_id', workRequestId)
    .maybeSingle()
  if (error) throw error
  return data || null
}

function isUniqueViolation(error) {
  return error?.code === '23505' || String(error?.message || '').includes('duplicate key')
}

async function assertEquipmentInDepartment(orgId, equipmentId, departmentId) {
  const { data, error } = await supabaseAdmin
    .from('equipment')
    .select('id, department_id, is_active')
    .eq('org_id', orgId)
    .eq('id', equipmentId)
    .maybeSingle()

  if (error) throw error
  if (!data || data.is_active === false) {
    const err = new Error('Selected asset is not available.')
    err.status = 400
    throw err
  }
  if (data.department_id !== departmentId) {
    const err = new Error('Asset does not belong to the selected executing department.')
    err.status = 400
    throw err
  }
}

async function assertDepartmentInOrg(orgId, departmentId, label = 'Department', { locationId } = {}) {
  const { data, error } = await supabaseAdmin
    .from('departments')
    .select('id, location_id, all_locations, is_active')
    .eq('org_id', orgId)
    .eq('id', departmentId)
    .maybeSingle()

  if (error) throw error
  if (!data || data.is_active === false) {
    const err = new Error(`${label} is not valid for this organization.`)
    err.status = 400
    throw err
  }
  if (locationId && data.location_id && !data.all_locations && data.location_id !== locationId) {
    const err = new Error(`${label} is not available at your location.`)
    err.status = 400
    throw err
  }
}

export async function createWorkRequest(orgId, profileId, email, body, { isOrgAdmin = false } = {}) {
  // Duplicate → prefilled create: block saves that are unchanged copies of the source.
  await enforceWorkRecordClone({
    body,
    loadSource: async (sourceId) => {
      const { data: source, error: sourceError } = await supabaseAdmin
        .from('work_requests')
        .select('*')
        .eq('org_id', orgId)
        .eq('id', sourceId)
        .maybeSingle()
      if (sourceError) throw sourceError
      return source || null
    },
    toComparable: toWorkRequestCloneComparable,
    uniqueKeys: WORK_REQUEST_CLONE_UNIQUE_KEYS,
    compareKeys: WORK_REQUEST_CLONE_COMPARE_KEYS,
  })

  const employee = await getEmployeeByProfile(orgId, profileId, { email })

  if (!employee?.department_id && !isOrgAdmin) {
    const err = new Error('Your account is not linked to a department.')
    err.status = 403
    throw err
  }

  const layout = await loadRuntimeFormLayout(orgId, 'work_request.create')
  const requireField = (key, whenNoLayout) => shouldRequire(layout, systemId(key), whenNoLayout)

  let requestType = body?.request_type
  const validTypes = new Set(REQUEST_TYPE_OPTIONS.map((opt) => opt.value))
  if (!validTypes.has(requestType)) {
    if (requireField('request_type', true)) {
      const err = new Error('Invalid request type.')
      err.status = 400
      throw err
    }
    requestType = 'inter_department'
  }

  let orderToId = body?.order_to_department_id || null
  let orderFromId = resolveOrderFromDepartmentId({
    isOrgAdmin,
    employeeDepartmentId: employee?.department_id || null,
    requestedOrderFromId: body?.order_from_department_id || null,
  })

  if (!orderFromId && isOrgAdmin && requireField('order_from_department_id', true)) {
    const err = new Error('Order from department is required.')
    err.status = 400
    throw err
  }

  if (orderFromId) {
    await assertDepartmentInOrg(orgId, orderFromId, 'Order from department', {
      locationId: isOrgAdmin ? null : (employee?.location_id || null),
    })
  }

  if (requestType === 'intra_department' || requestType === 'user_self') {
    orderToId = orderFromId
  }

  if (!orderToId) {
    if (requireField('order_to_department_id', true)) {
      const err = new Error('Order To department is required.')
      err.status = 400
      throw err
    }
    orderToId = orderFromId
  }
  if (!orderFromId || !orderToId) {
    const err = new Error('A department is required to save this request.')
    err.status = 400
    throw err
  }

  if (requestType === 'inter_department' && orderToId === orderFromId) {
    if (requireField('order_to_department_id', true)) {
      const err = new Error('Inter-department requests must select a different Order To department.')
      err.status = 400
      throw err
    }
    requestType = 'intra_department'
  }

  await assertDepartmentInOrg(orgId, orderToId, 'Order to department', {
    locationId: isOrgAdmin ? null : (employee?.location_id || null),
  })

  const isDraft = body?.save_as === 'draft'

  const fieldLimits = await getTextFieldLimitsMap(orgId)
  let problem = clipTrimmedToLimit(fieldLimits, 'problem_description', body?.problem_description) || ''
  let shortDescription = clipTrimmedToLimit(fieldLimits, 'short_description', body?.short_description) || ''
  let priority = canonicalWorkRequestPriority(body?.priority, 'medium')
  const equipmentId = body?.equipment_id || null

  if (isDraft) {
    if (!['high', 'medium', 'low'].includes(priority)) {
      priority = 'medium'
    }
    if (equipmentId) {
      await assertEquipmentInDepartment(orgId, equipmentId, orderToId)
    }
  } else {
    if (requireField('short_description', true) && !shortDescription) {
      const err = new Error('Short description is required.')
      err.status = 400
      throw err
    }

    if (requireField('problem_description', true) && !problem) {
      const err = new Error('Problem description is required.')
      err.status = 400
      throw err
    }
    if (!problem) problem = ''

    if (!['high', 'medium', 'low'].includes(priority)) {
      if (requireField('priority', true)) {
        const err = new Error('Priority is required.')
        err.status = 400
        throw err
      }
      priority = 'medium'
    }

    if (requireField('asset_picker', true) && !equipmentId) {
      const err = new Error('An asset selection is required.')
      err.status = 400
      throw err
    }

    if (equipmentId) {
      await assertEquipmentInDepartment(orgId, equipmentId, orderToId)
    }

    if (requireField('asset_picker', true)) {
      const equipmentList = await listEquipmentForDepartment(orgId, orderToId)
      if (!equipmentList.length) {
        const err = new Error('No assets are available for the selected department.')
        err.status = 400
        throw err
      }
    }
  }

  const moduleApprovals = await loadModuleApprovals(orgId)
  const approvalRequired = moduleApprovals.work_request !== false
  const status = isDraft ? 'draft' : resolveInitialStatus(requestType, approvalRequired)
  const requestNumber = isDraft ? null : await generateWorkRequestNumber(orgId, orderToId)
  const assetHierarchy = equipmentId ? await buildAssetHierarchy(orgId, equipmentId) : []
  const now = new Date().toISOString()
  const maintenanceFormSchema = await buildManualWorkOrderFormSchema(orgId)
  const formFieldValues = clipDynamicFieldValues(
    fieldLimits,
    maintenanceFormSchema,
    body?.form_field_values && typeof body.form_field_values === 'object'
      ? body.form_field_values
      : {},
  )

  const jobNatureField = await resolveJobNatureField(orgId)
  const jobNatureOptions = (await resolveJobNatureChoiceList(orgId)).map((row) => row.value)
  let jobNature = String(body?.job_nature || '').trim() || null
  if (jobNature && jobNatureOptions.length && !jobNatureOptions.includes(jobNature)) {
    const err = new Error('Selected job nature is not valid.')
    err.status = 400
    throw err
  }
  if (!isDraft && jobNatureField?.is_required && requireField('job_nature', true) && !jobNature) {
    const err = new Error('Job nature is required.')
    err.status = 400
    throw err
  }
  if (!isDraft && !jobNature && jobNatureOptions.length && requireField('job_nature', true)) {
    const err = new Error('Job nature is required.')
    err.status = 400
    throw err
  }
  const isBreakdown = jobNature
    ? isBreakdownJobNature(jobNature)
    : Boolean(body?.is_breakdown)

  let checklistTemplateId = null
  let checklistSnapshot = {}
  if (body?.checklist_template_id) {
    const template = await assertChecklistForForm(orgId, body.checklist_template_id, 'work_request.create')
    checklistTemplateId = template.id
    checklistSnapshot = await snapshotChecklistTemplate(orgId, template.id) || {}
  }
  if (!isDraft) {
    await assertChecklistSelected(orgId, 'work_request.create', checklistTemplateId)
    await assertChecklistSelected(
      orgId,
      workOrderFormIdForSource(mapRequestTypeToSource(requestType)),
      checklistTemplateId,
    )
  }

  const insertPayload = {
    org_id: orgId,
    request_number: requestNumber,
    request_type: requestType,
    status,
    request_date: now,
    order_from_department_id: orderFromId,
    order_to_department_id: orderToId,
    equipment_id: equipmentId,
    asset_hierarchy: assetHierarchy,
    short_description: shortDescription,
    problem_description: problem,
    job_nature: jobNature,
    is_breakdown: isBreakdown,
    priority,
    remarks: clipTrimmedToLimit(fieldLimits, 'remarks', body?.remarks),
    attachments: Array.isArray(body?.attachments) ? body.attachments : [],
    form_field_values: formFieldValues,
    requested_by: profileId,
    checklist_template_id: checklistTemplateId,
    checklist_snapshot: checklistSnapshot,
    checklist_values: {},
    updated_at: now,
  }
  let { data: row, error } = await supabaseAdmin
    .from('work_requests')
    .insert(insertPayload)
    .select('*')
    .single()
  if (error && /checklist_/i.test(error.message || '')) {
    if (checklistTemplateId) {
      const err = new Error('Apply the module-actions database patch before attaching a work request checklist.')
      err.status = 400
      throw err
    }
    delete insertPayload.checklist_template_id
    delete insertPayload.checklist_snapshot
    delete insertPayload.checklist_values
    const retry = await supabaseAdmin.from('work_requests').insert(insertPayload).select('*').single()
    row = retry.data
    error = retry.error
  }
  if (error) throw error

  await addTimelineEvent(
    orgId,
    row.id,
    isDraft ? 'draft_saved' : 'created',
    isDraft
      ? 'Work request saved as draft.'
      : `Work request ${requestNumber} submitted.`,
    profileId,
    { status },
  )

  if (!isDraft) {
    return finalizeSubmittedWorkRequest(orgId, profileId, row, {
      employeeId: employee?.id || null,
    })
  }

  return enrichWorkRequest(row)
}

async function finalizeSubmittedWorkRequest(orgId, profileId, row, { employeeId = null } = {}) {
  const requestNumber = row.request_number
  const shortDescription = row.short_description || ''
  try {
    await notifyWorkRequestInbox(orgId, row, {
      title: 'New work request',
      body: requestNumber,
      data: {
        work_request_id: row.id,
        type: 'work_request_created',
        actor_id: profileId,
        message: shortDescription,
      },
      url: '/',
    })
  } catch {
    // non-blocking
  }

  if (row.status !== 'submitted') {
    return enrichWorkRequest(row)
  }

  // Spec: Intra / User Self / Manual (and Inter when approval disabled) auto-convert to WO
  try {
    const disabledModules = await loadOrgDisabledModules(orgId)
    if (!isProductModuleEnabled(disabledModules, 'work_orders')) {
      return enrichWorkRequest(row)
    }
    const { updated, workOrder, woNumber } = await createLinkedWorkOrderFromRequest(
      orgId,
      profileId,
      row,
      {
        autoApproved: true,
        assigneeIds: row.request_type === 'user_self' && employeeId ? [employeeId] : [],
      },
    )
    try {
      await notifyWorkOrderGenerated(orgId, row, {
        workOrder,
        woNumber,
        actorId: profileId,
        includeInbox: true,
      })
    } catch (notifyError) {
      console.warn('Work order generated notification failed:', notifyError.message)
    }
    return enrichWorkRequest(updated)
  } catch (convertError) {
    // Request is saved; conversion failure should not hide the WR
    console.error('Auto WO conversion failed:', convertError.message)
  }

  return enrichWorkRequest(row)
}

/**
 * Submit an existing draft work request (assign number, leave draft, run post-submit flow).
 */
export async function submitWorkRequestDraft(orgId, profileId, email, workRequestId, { isOrgAdmin = false } = {}) {
  const { data: wr, error } = await supabaseAdmin
    .from('work_requests')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .maybeSingle()

  if (error) throw error
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }
  if (wr.status !== 'draft') {
    const err = new Error('Only draft work requests can be submitted.')
    err.status = 400
    throw err
  }
  if (!isOrgAdmin && wr.requested_by !== profileId) {
    const err = new Error('Only the requester can submit this draft.')
    err.status = 403
    throw err
  }

  const employee = await getEmployeeByProfile(orgId, profileId, { email })
  const layout = await loadRuntimeFormLayout(orgId, 'work_request.create')
  const requireField = (key, whenNoLayout) => shouldRequire(layout, systemId(key), whenNoLayout)

  const orderFromId = wr.order_from_department_id
  const orderToId = wr.order_to_department_id
  const requestType = wr.request_type
  const equipmentId = wr.equipment_id || null

  if (!orderFromId || !orderToId) {
    const err = new Error('Order from and Order to departments are required before submitting.')
    err.status = 400
    throw err
  }

  if (requireField('asset_picker', true) && !equipmentId) {
    const err = new Error('An asset selection is required before submitting.')
    err.status = 400
    throw err
  }

  const jobNatureField = await resolveJobNatureField(orgId)
  const jobNatureOptions = (await resolveJobNatureChoiceList(orgId)).map((row) => row.value)
  const jobNature = String(wr.job_nature || '').trim() || null
  if (jobNatureField?.is_required && requireField('job_nature', true) && !jobNature) {
    const err = new Error('Job nature is required before submitting.')
    err.status = 400
    throw err
  }
  if (!jobNature && jobNatureOptions.length && requireField('job_nature', true)) {
    const err = new Error('Job nature is required before submitting.')
    err.status = 400
    throw err
  }

  await assertChecklistSelected(orgId, 'work_request.create', wr.checklist_template_id || null)
  await assertChecklistSelected(
    orgId,
    workOrderFormIdForSource(mapRequestTypeToSource(requestType)),
    wr.checklist_template_id || null,
  )

  const moduleApprovals = await loadModuleApprovals(orgId)
  const approvalRequired = moduleApprovals.work_request !== false
  const status = resolveInitialStatus(requestType, approvalRequired)
  const requestNumber = await generateWorkRequestNumber(orgId, orderToId)
  const now = new Date().toISOString()

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update({
      status,
      request_number: requestNumber,
      request_date: now,
      updated_at: now,
    })
    .eq('id', workRequestId)
    .eq('org_id', orgId)
    .eq('status', 'draft')
    .select('*')
    .single()

  if (updateError) throw updateError
  if (!updated) {
    const err = new Error('Draft was already submitted or removed.')
    err.status = 409
    throw err
  }

  await addTimelineEvent(
    orgId,
    updated.id,
    'created',
    `Work request ${requestNumber} submitted.`,
    profileId,
    { status },
  )

  return finalizeSubmittedWorkRequest(orgId, profileId, updated, {
    employeeId: employee?.id || null,
  })
}

async function countWorkOrderAssignees(orgId, workOrderId) {
  if (!workOrderId) return 0
  const { count, error } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('work_order_id', workOrderId)
  if (error) throw error
  return count || 0
}

/**
 * Whether the caller may edit this work request, and in which mode
 * (`draft`, or `submitted` while no technician is assigned on the linked work order).
 * The server is the source of truth; the client only mirrors this for the Edit button.
 */
export async function getWorkRequestEditAccess(orgId, wr, { profileId, isOrgAdmin = false } = {}) {
  const status = wr?.status
  const needsAssigneeCheck = status !== 'draft' && Boolean(wr?.manual_work_order_id)
  const assigneeCount = needsAssigneeCheck
    ? await countWorkOrderAssignees(orgId, wr.manual_work_order_id)
    : 0
  return resolveWorkRequestEditMode({
    status,
    requestedBy: wr?.requested_by,
    profileId,
    isOrgAdmin,
    assigneeCount,
  })
}

async function equipmentNamesById(orgId, ids) {
  const unique = [...new Set((ids || []).filter(Boolean))]
  if (!unique.length) return new Map()
  const { data, error } = await supabaseAdmin
    .from('equipment')
    .select('id, name, code')
    .eq('org_id', orgId)
    .in('id', unique)
  if (error) throw error
  return new Map((data || []).map((row) => [
    row.id,
    [row.name, row.code].filter(Boolean).join(' · ') || row.id,
  ]))
}

async function departmentNamesById(orgId, ids) {
  const unique = [...new Set((ids || []).filter(Boolean))]
  if (!unique.length) return new Map()
  const { data, error } = await supabaseAdmin
    .from('departments')
    .select('id, name')
    .eq('org_id', orgId)
    .in('id', unique)
  if (error) throw error
  return new Map((data || []).map((row) => [row.id, row.name || row.id]))
}

/** Display-ready snapshot of the fields shown in the "edited" timeline line. */
async function workRequestChangeSnapshots(orgId, before, after) {
  const [equipment, departments] = await Promise.all([
    equipmentNamesById(orgId, [before.equipment_id, after.equipment_id]),
    departmentNamesById(orgId, [
      before.order_from_department_id,
      after.order_from_department_id,
      before.order_to_department_id,
      after.order_to_department_id,
    ]),
  ])
  const snap = (row) => ({
    request_type: row.request_type,
    order_from_department_id: departments.get(row.order_from_department_id) || '',
    order_to_department_id: departments.get(row.order_to_department_id) || '',
    equipment_id: equipment.get(row.equipment_id) || '',
    short_description: row.short_description,
    problem_description: row.problem_description,
    job_nature: row.job_nature,
    priority: row.priority,
    remarks: row.remarks,
  })
  return { before: snap(before), after: snap(after) }
}

/**
 * Update a work request the caller may still edit: a draft (creator or org admin,
 * optionally submitting after save), or a submitted request until a technician
 * is assigned on its linked work order.
 */
export async function updateWorkRequestDraft(orgId, profileId, email, workRequestId, body = {}, {
  isOrgAdmin = false,
} = {}) {
  const { data: wr, error } = await supabaseAdmin
    .from('work_requests')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .maybeSingle()

  if (error) throw error
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }
  const access = await getWorkRequestEditAccess(orgId, wr, { profileId, isOrgAdmin })
  if (!access.allowed) {
    const err = new Error(access.reason)
    err.status = wr.requested_by !== profileId && !isOrgAdmin ? 403 : 400
    throw err
  }
  const submittedEdit = access.mode === 'submitted'
  // Once a work order exists, routing and checklist are fixed; everything else can change.
  const routingLocked = submittedEdit && Boolean(wr.manual_work_order_id)

  const employee = await getEmployeeByProfile(orgId, profileId, { email })
  const layout = await loadRuntimeFormLayout(orgId, 'work_request.create')
  const requireField = (key, whenNoLayout) => shouldRequire(layout, systemId(key), whenNoLayout)

  let requestType = routingLocked ? wr.request_type : (body?.request_type || wr.request_type)
  const validTypes = new Set(REQUEST_TYPE_OPTIONS.map((opt) => opt.value))
  if (!validTypes.has(requestType)) requestType = wr.request_type || 'inter_department'

  let orderFromId = routingLocked
    ? (wr.order_from_department_id || null)
    : resolveOrderFromDepartmentId({
      isOrgAdmin,
      employeeDepartmentId: employee?.department_id || wr.order_from_department_id || null,
      requestedOrderFromId: body?.order_from_department_id ?? wr.order_from_department_id,
    })
  let orderToId = routingLocked
    ? (wr.order_to_department_id || null)
    : (body?.order_to_department_id ?? wr.order_to_department_id ?? null)

  if (requestType === 'intra_department' || requestType === 'user_self') {
    orderToId = orderFromId
  }
  if (!orderToId) orderToId = orderFromId

  if (orderFromId) {
    await assertDepartmentInOrg(orgId, orderFromId, 'Order from department', {
      locationId: isOrgAdmin ? null : (employee?.location_id || null),
    })
  }
  if (orderToId) {
    await assertDepartmentInOrg(orgId, orderToId, 'Order to department', {
      locationId: isOrgAdmin ? null : (employee?.location_id || null),
    })
  }

  const fieldLimits = await getTextFieldLimitsMap(orgId)
  const equipmentId = body?.equipment_id !== undefined ? (body.equipment_id || null) : wr.equipment_id
  if (equipmentId && orderToId) {
    await assertEquipmentInDepartment(orgId, equipmentId, orderToId)
  }

  const maintenanceFormSchema = await buildManualWorkOrderFormSchema(orgId)
  const formFieldValues = clipDynamicFieldValues(
    fieldLimits,
    maintenanceFormSchema,
    body?.form_field_values && typeof body.form_field_values === 'object'
      ? body.form_field_values
      : (wr.form_field_values || {}),
  )

  const jobNatureOptions = (await resolveJobNatureChoiceList(orgId)).map((row) => row.value)
  let jobNature = body?.job_nature !== undefined
    ? (String(body.job_nature || '').trim() || null)
    : (wr.job_nature || null)
  if (jobNature && jobNatureOptions.length && !jobNatureOptions.includes(jobNature)) {
    const err = new Error('Selected job nature is not valid.')
    err.status = 400
    throw err
  }

  const checklistBody = routingLocked ? {} : (body || {})
  let checklistTemplateId = checklistBody.checklist_template_id !== undefined
    ? (checklistBody.checklist_template_id || null)
    : (wr.checklist_template_id || null)
  let checklistSnapshot = wr.checklist_snapshot || {}
  if (checklistBody.checklist_template_id) {
    const template = await assertChecklistForForm(orgId, checklistBody.checklist_template_id, 'work_request.create')
    checklistTemplateId = template.id
    checklistSnapshot = await snapshotChecklistTemplate(orgId, template.id) || {}
  } else if (checklistBody.checklist_template_id === null) {
    checklistTemplateId = null
    checklistSnapshot = {}
  }

  const now = new Date().toISOString()
  const updates = {
    request_type: requestType,
    order_from_department_id: orderFromId,
    order_to_department_id: orderToId,
    equipment_id: equipmentId,
    asset_hierarchy: equipmentId ? await buildAssetHierarchy(orgId, equipmentId) : [],
    short_description: clipTrimmedToLimit(
      fieldLimits,
      'short_description',
      body?.short_description !== undefined ? body.short_description : wr.short_description,
    ) || '',
    problem_description: clipTrimmedToLimit(
      fieldLimits,
      'problem_description',
      body?.problem_description !== undefined ? body.problem_description : wr.problem_description,
    ) || '',
    job_nature: jobNature,
    is_breakdown: breakdownFlagForJobNature(jobNature, body?.is_breakdown ?? wr.is_breakdown),
    priority: canonicalWorkRequestPriority(
      body?.priority !== undefined ? body.priority : wr.priority,
      'medium',
    ),
    remarks: clipTrimmedToLimit(
      fieldLimits,
      'remarks',
      body?.remarks !== undefined ? body.remarks : wr.remarks,
    ),
    attachments: Array.isArray(body?.attachments) ? body.attachments : (wr.attachments || []),
    form_field_values: formFieldValues,
    checklist_template_id: checklistTemplateId,
    checklist_snapshot: checklistSnapshot,
    updated_at: now,
  }

  // Soft validation for required routing when saving draft (still allow incomplete drafts)
  if (!orderFromId && requireField('order_from_department_id', true) && isOrgAdmin) {
    // keep null — draft may be incomplete
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update(updates)
    .eq('id', workRequestId)
    .eq('org_id', orgId)
    .eq('status', wr.status)
    .select('*')
    .single()

  if (updateError) throw updateError

  if (submittedEdit) {
    await recordSubmittedWorkRequestEdit(orgId, profileId, wr, updated)
    return enrichWorkRequest(updated)
  }

  await addTimelineEvent(
    orgId,
    updated.id,
    'draft_saved',
    'Work request draft updated.',
    profileId,
    { status: 'draft' },
  )

  if (body?.save_as === 'submit') {
    return submitWorkRequestDraft(orgId, profileId, email, workRequestId, { isOrgAdmin })
  }

  return enrichWorkRequest(updated)
}

/**
 * After a requester edits a submitted request: mirror the copied fields onto the
 * linked work order (status, approval and assignees are not touched) and write
 * the activity lines with what changed.
 */
async function recordSubmittedWorkRequestEdit(orgId, profileId, before, after) {
  if (after.priority !== before.priority) {
    await syncWorkRequestPriorityField(orgId, after.id, after.priority)
  }

  const snapshots = await workRequestChangeSnapshots(orgId, before, after)
  const changes = diffWorkRequestFields(snapshots.before, snapshots.after)
  const message = changes.length
    ? formatChangeMessage('Work request edited by requester.', changes)
    : 'Work request saved by requester with no field changes.'
  await addTimelineEvent(orgId, after.id, 'request_edited', message, profileId, {
    changes: changes.map(({ key, from, to }) => ({ key, from, to })),
  })

  if (!after.manual_work_order_id) return

  const { error } = await supabaseAdmin
    .from('manual_work_orders')
    .update({
      equipment_id: after.equipment_id,
      asset_hierarchy: after.asset_hierarchy || [],
      short_description: after.short_description || null,
      problem_description: after.problem_description,
      is_breakdown: Boolean(after.is_breakdown),
      priority: after.priority,
      attachments: Array.isArray(after.attachments) ? after.attachments : [],
      form_field_values: after.form_field_values && typeof after.form_field_values === 'object'
        ? after.form_field_values
        : {},
      updated_at: after.updated_at,
    })
    .eq('org_id', orgId)
    .eq('id', after.manual_work_order_id)
  if (error) throw error

  await addWorkOrderTimelineEvent(
    orgId,
    after.manual_work_order_id,
    'request_edited',
    message,
    profileId,
    { metadata: { work_request_id: after.id } },
  )
}

/**
 * Job Nature / Priority chosen while assigning a work order that came from a
 * work request. Saves the request and work order, clears breakdown-only values when
 * the job moves away from Breakdown, and writes the activity lines.
 * Returns null when nothing applies (no linked request, nothing sent, nothing changed).
 */
export async function applyAssignmentNatureChange(orgId, profileId, workOrder, {
  jobNature,
  priority,
} = {}) {
  if (!workOrder?.work_request_id) return null
  const nextJobNature = String(jobNature ?? '').trim() || undefined
  const nextPriority = priority === undefined || priority === null || priority === ''
    ? undefined
    : canonicalWorkRequestPriority(priority, '')
  if (nextJobNature === undefined && nextPriority === undefined) return null

  const [{ data: wr, error: wrError }, { data: wo, error: woError }] = await Promise.all([
    supabaseAdmin
      .from('work_requests')
      .select('id, job_nature, is_breakdown, priority')
      .eq('org_id', orgId)
      .eq('id', workOrder.work_request_id)
      .maybeSingle(),
    supabaseAdmin
      .from('manual_work_orders')
      .select('id, priority, is_breakdown, source_type')
      .eq('org_id', orgId)
      .eq('id', workOrder.id)
      .maybeSingle(),
  ])
  if (wrError) throw wrError
  if (woError) throw woError
  if (!wr || !wo) return null

  if (nextJobNature) {
    const allowed = (await resolveJobNatureChoiceList(orgId)).map((row) => row.value)
    if (allowed.length && !allowed.includes(nextJobNature)) {
      const err = new Error('Selected job nature is not valid.')
      err.status = 400
      throw err
    }
  }

  const resolved = resolveAssignmentNatureChange({
    currentJobNature: wr.job_nature,
    currentPriority: wo.priority || wr.priority,
    nextJobNature,
    nextPriority,
    currentIsBreakdown: Boolean(wr.is_breakdown),
  })
  if (!resolved.changes.length && !resolved.breakdownChanged) return null

  const now = new Date().toISOString()
  const requestUpdate = { updated_at: now }
  if (nextJobNature !== undefined) {
    requestUpdate.job_nature = resolved.jobNature
    requestUpdate.is_breakdown = resolved.isBreakdown
  }
  if (nextPriority !== undefined) requestUpdate.priority = resolved.priority || wr.priority
  const { error: requestError } = await supabaseAdmin
    .from('work_requests')
    .update(requestUpdate)
    .eq('org_id', orgId)
    .eq('id', wr.id)
  if (requestError) throw requestError

  if (resolved.breakdownChanged) {
    const orderUpdate = { is_breakdown: resolved.isBreakdown, updated_at: now }
    // Moving away from Breakdown: drop the breakdown-only times and hours so a later
    // completion does not ask for them.
    if (!resolved.isBreakdown) {
      orderUpdate.breakdown_start_at = null
      orderUpdate.breakdown_end_at = null
      orderUpdate.breakdown_duration_hours = null
    }
    const { error: orderError } = await supabaseAdmin
      .from('manual_work_orders')
      .update(orderUpdate)
      .eq('org_id', orgId)
      .eq('id', wo.id)
    if (orderError) throw orderError
    if (!resolved.isBreakdown) {
      const { error: valuesError } = await supabaseAdmin
        .from('org_form_field_values')
        .delete()
        .eq('org_id', orgId)
        .eq('form_id', workOrderFormIdForSource(wo.source_type))
        .eq('record_id', wo.id)
        .in('field_id', [OPERATIONAL_BREAKDOWN_HOURS_FIELD_ID, ACTIVE_REPAIR_HOURS_FIELD_ID])
      if (valuesError) throw valuesError
    }
  }

  if (nextPriority !== undefined && resolved.priority && resolved.priority !== wr.priority) {
    await syncWorkRequestPriorityField(orgId, wr.id, resolved.priority)
  }

  const message = formatChangeMessage('Updated while assigning.', resolved.changes)
    || 'Updated while assigning.'
  await addTimelineEvent(orgId, wr.id, 'assignment_updated', message, profileId, {
    changes: resolved.changes.map(({ key, from, to }) => ({ key, from, to })),
    manual_work_order_id: wo.id,
  })
  await addWorkOrderTimelineEvent(orgId, wo.id, 'assignment_updated', message, profileId, {
    metadata: { work_request_id: wr.id },
  })

  return resolved
}

async function syncWorkOrderAssignees(orgId, workOrderId, employeeIds) {
  await supabaseAdmin
    .from('manual_work_order_assignees')
    .delete()
    .eq('org_id', orgId)
    .eq('work_order_id', workOrderId)

  if (!employeeIds?.length) return

  const rows = employeeIds.map((employeeId) => ({
    org_id: orgId,
    work_order_id: workOrderId,
    employee_id: employeeId,
  }))

  const { error } = await supabaseAdmin.from('manual_work_order_assignees').insert(rows)
  if (error) throw error
}

export function resolveLinkedWorkOrderAssignment({
  orderToDepartmentId = null,
  equipmentDepartmentId = null,
  equipmentLocationId = null,
  orderToDepartmentLocationId = null,
  orderFromDepartmentLocationId = null,
  requesterLocationId = null,
  approverLocationId = null,
  singleOrgLocationId = null,
} = {}) {
  const departmentId = orderToDepartmentId || equipmentDepartmentId || null
  const locationId = equipmentLocationId
    || orderToDepartmentLocationId
    || orderFromDepartmentLocationId
    || requesterLocationId
    || approverLocationId
    || singleOrgLocationId
    || null
  // DB constraint: manual_work_orders_dept_requires_location_chk requires assigned_location_id when assigned_department_id is set
  const assignedDepartmentId = locationId ? departmentId : null
  return {
    departmentId,
    assignedDepartmentId,
    assignedLocationId: locationId,
  }
}

/**
 * Create a linked manual work order from a work request (approval or auto-convert).
 */
async function createLinkedWorkOrderFromRequest(orgId, profileId, wr, {
  assigneeIds = [],
  workCenter = null,
  priority = null,
  assignmentRemarks = null,
  plannedStartAt = null,
  plannedEndAt = null,
  plannedDurationHours = null,
  autoApproved = false,
} = {}) {
  const fieldLimits = await getTextFieldLimitsMap(orgId)
  const limitedAssignmentRemarks = clipTrimmedToLimit(fieldLimits, 'remarks', assignmentRemarks)
  const explicitAssigneeIds = [...new Set((assigneeIds || []).filter(Boolean))]
  let creatorEmployee = null
  if (!explicitAssigneeIds.length && wr?.request_type === 'user_self' && wr.requested_by) {
    creatorEmployee = await getEmployeeByProfile(orgId, wr.requested_by)
  }
  const resolvedAssigneeIds = assigneeIdsForUserSelfRequest(
    wr?.request_type,
    explicitAssigneeIds,
    creatorEmployee?.id || null,
  )

  const { data: equipment } = wr?.equipment_id
    ? await supabaseAdmin
        .from('equipment')
        .select('location_id, department_id')
        .eq('id', wr.equipment_id)
        .maybeSingle()
    : { data: null }

  const candidateDepartmentId = wr?.order_to_department_id || equipment?.department_id || null
  let orderToDepartmentLocationId = null
  let orderFromDepartmentLocationId = null
  let requesterLocationId = creatorEmployee?.location_id || null
  let approverLocationId = null
  let singleOrgLocationId = null

  if (!equipment?.location_id) {
    const deptIds = [...new Set([candidateDepartmentId, wr?.order_from_department_id].filter(Boolean))]
    if (deptIds.length) {
      const { data: depts } = await supabaseAdmin
        .from('departments')
        .select('id, location_id')
        .eq('org_id', orgId)
        .in('id', deptIds)
      const deptLocationById = new Map((depts || []).map((d) => [d.id, d.location_id || null]))
      if (candidateDepartmentId) {
        orderToDepartmentLocationId = deptLocationById.get(candidateDepartmentId) || null
      }
      if (wr?.order_from_department_id) {
        orderFromDepartmentLocationId = deptLocationById.get(wr.order_from_department_id) || null
      }
    }

    if (!orderToDepartmentLocationId && !orderFromDepartmentLocationId) {
      if (!requesterLocationId && wr?.requested_by) {
        const reqEmp = await getEmployeeByProfile(orgId, wr.requested_by)
        requesterLocationId = reqEmp?.location_id || null
      }
      if (!requesterLocationId && profileId && profileId !== wr?.requested_by) {
        const appEmp = await getEmployeeByProfile(orgId, profileId)
        approverLocationId = appEmp?.location_id || null
      }
      if (!requesterLocationId && !approverLocationId) {
        const { data: activeLocs } = await supabaseAdmin
          .from('org_locations')
          .select('id')
          .eq('org_id', orgId)
          .eq('is_active', true)
          .limit(2)
        if ((activeLocs || []).length === 1) {
          singleOrgLocationId = activeLocs[0].id
        }
      }
    }
  }

  const {
    departmentId,
    assignedDepartmentId,
    assignedLocationId,
  } = resolveLinkedWorkOrderAssignment({
    orderToDepartmentId: wr?.order_to_department_id || null,
    equipmentDepartmentId: equipment?.department_id || null,
    equipmentLocationId: equipment?.location_id || null,
    orderToDepartmentLocationId,
    orderFromDepartmentLocationId,
    requesterLocationId,
    approverLocationId,
    singleOrgLocationId,
  })

  let workOrder = await getWorkOrderForRequest(orgId, wr.id)
  const sourceType = mapRequestTypeToSource(wr.request_type)
  const resolvedPriority = canonicalWorkRequestPriority(priority, wr.priority)
  const resolvedWorkCenter = String(workCenter || '').trim() || 'General'
  let woNumber = workOrder?.wo_number || null

  const woFormId = workOrderFormIdForSource(sourceType)
  await assertChecklistSelected(orgId, woFormId, wr.checklist_template_id)

  if (!workOrder) {
    woNumber = await generateWorkOrderNumber(orgId, departmentId)
    const initialStatus = await assignedStatusForTechnicians(
      orgId,
      woFormId,
      Boolean(resolvedAssigneeIds.length),
    )
    const insert = await supabaseAdmin
      .from('manual_work_orders')
      .insert({
        org_id: orgId,
        status: initialStatus,
        wo_number: woNumber,
        source_type: sourceType,
        created_by: profileId,
        supervisor_id: profileId,
        requester_id: wr.requested_by,
        assigned_department_id: assignedDepartmentId,
        assigned_location_id: assignedLocationId,
        work_request_id: wr.id,
        equipment_id: wr.equipment_id,
        asset_hierarchy: wr.equipment_id
          ? await buildAssetHierarchy(orgId, wr.equipment_id)
          : (wr.asset_hierarchy || []),
        short_description: wr.short_description || null,
        problem_description: wr.problem_description,
        is_breakdown: Boolean(wr.is_breakdown),
        priority: resolvedPriority,
        attachments: Array.isArray(wr.attachments) ? wr.attachments : [],
        form_field_values: wr.form_field_values && typeof wr.form_field_values === 'object'
          ? wr.form_field_values
          : {},
        work_center: resolvedWorkCenter,
        special_instructions: assignmentRemarks?.trim() || null,
        planned_start_at: plannedStartAt || null,
        planned_end_at: plannedEndAt || null,
        planned_duration_hours: plannedDurationHours ?? null,
        checklist_template_id: wr.checklist_template_id || null,
        checklist_snapshot: wr.checklist_snapshot || {},
        checklist_values: {},
      })
      .select('*')
      .single()

    if (insert.error) {
      if (!isUniqueViolation(insert.error)) throw insert.error
      workOrder = await getWorkOrderForRequest(orgId, wr.id)
      if (!workOrder) throw insert.error
    } else {
      workOrder = insert.data
    }
  } else {
    const repairPatch = {}
    if (wr.short_description && !String(workOrder.short_description || '').trim()) {
      repairPatch.short_description = wr.short_description
    }
    if (!workOrder.assigned_location_id && assignedLocationId) {
      repairPatch.assigned_location_id = assignedLocationId
    }
    if (!workOrder.assigned_department_id && assignedDepartmentId && (workOrder.assigned_location_id || assignedLocationId)) {
      repairPatch.assigned_department_id = assignedDepartmentId
    }
    if (Object.keys(repairPatch).length) {
      await supabaseAdmin
        .from('manual_work_orders')
        .update(repairPatch)
        .eq('id', workOrder.id)
      workOrder = { ...workOrder, ...repairPatch }
    }
  }

  const linkedNumber = workOrder.wo_number || woNumber

  if (resolvedAssigneeIds.length) {
    await syncWorkOrderAssignees(orgId, workOrder.id, resolvedAssigneeIds)
    const nextStatus = await maybePromoteAssignedToAccepted(orgId, {
      formId: workOrderFormIdForSource(workOrder.source_type || sourceType),
      workOrderId: workOrder.id,
      currentStatus: workOrder.status,
      hasAssignees: true,
    })
    workOrder = { ...workOrder, status: nextStatus }
  }

  if (!wr.manual_work_order_id) {
    await addWorkOrderTimelineEvent(
      orgId,
      workOrder.id,
      'work_order_generated',
      `Work order ${linkedNumber} generated from ${wr.request_number}.`,
      profileId,
      { newStatus: workOrder.status, metadata: { work_request_id: wr.id, auto_approved: autoApproved } },
    )

    await addWorkOrderAuditEntry(
      orgId,
      workOrder.id,
      profileId,
      autoApproved ? 'auto_created_from_work_request' : 'created_from_work_request',
      {
        newStatus: workOrder.status,
        departmentId,
        remarks: limitedAssignmentRemarks,
        metadata: { work_request_id: wr.id, wo_number: linkedNumber },
      },
    )
  }

  if (wr.status === 'approved' && wr.manual_work_order_id === workOrder.id) {
    return { workOrder, updated: wr, woNumber: linkedNumber, assigneeIds: resolvedAssigneeIds }
  }

  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update({
      status: 'approved',
      execution_status: 'assigned',
      approved_by: profileId,
      approved_at: now,
      approval_remarks: limitedAssignmentRemarks || (autoApproved ? 'Auto-converted (no approval required).' : null),
      manual_work_order_id: workOrder.id,
      priority: resolvedPriority,
      updated_at: now,
    })
    .eq('id', wr.id)
    .select('*')
    .single()

  if (updateError) throw updateError
  await syncWorkRequestPriorityField(orgId, wr.id, resolvedPriority)

  await addTimelineEvent(
    orgId,
    wr.id,
    autoApproved ? 'auto_approved' : 'approved',
    autoApproved
      ? `Work request auto-converted. Work order ${linkedNumber} generated.`
      : `Work request approved. Work order ${linkedNumber} generated.`,
    // Auto-approval is a system action — do not attribute it to the submitter.
    autoApproved ? null : profileId,
    { manual_work_order_id: workOrder.id, wo_number: linkedNumber, assignee_ids: resolvedAssigneeIds },
  )
  await addTimelineEvent(
    orgId,
    wr.id,
    'work_order_generated',
    `Work order ${linkedNumber} linked.`,
    profileId,
    { manual_work_order_id: workOrder.id, wo_number: linkedNumber },
  )

  if (resolvedAssigneeIds.length) {
    await recordTechnicianAssignment(orgId, profileId, {
      ...workOrder,
      work_request_id: workOrder.work_request_id || wr.id,
    }, resolvedAssigneeIds)
  }

  return { workOrder, updated, woNumber: linkedNumber, assigneeIds: resolvedAssigneeIds }
}

async function loadEmployeesByProfileIds(orgId, profileIds) {
  const ids = [...new Set((profileIds || []).filter(Boolean))]
  const byProfile = new Map()
  if (!ids.length) return byProfile

  const { data, error } = await supabaseAdmin
    .from('org_employees')
    .select('id, name, profile_id, email')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .in('profile_id', ids)
  if (error) throw error
  for (const employee of data || []) {
    if (employee.profile_id && !byProfile.has(employee.profile_id)) {
      byProfile.set(employee.profile_id, employee)
    }
  }

  const missing = ids.filter((id) => !byProfile.has(id))
  if (!missing.length) return byProfile

  const { data: people, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('id, email')
    .in('id', missing)
  if (profileError) throw profileError

  const profileByEmail = new Map()
  const emails = []
  for (const person of people || []) {
    const email = String(person.email || '').trim()
    if (!email) continue
    emails.push(email)
    profileByEmail.set(email.toLowerCase(), person.id)
  }
  if (!emails.length) return byProfile

  const { data: byEmail, error: emailError } = await supabaseAdmin
    .from('org_employees')
    .select('id, name, profile_id, email')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .in('email', emails)
  if (emailError) throw emailError
  for (const employee of byEmail || []) {
    const profileId = profileByEmail.get(String(employee.email || '').trim().toLowerCase())
    if (profileId && !byProfile.has(profileId)) byProfile.set(profileId, employee)
  }
  return byProfile
}

/**
 * Assign the work-request creator on user self work orders that were converted
 * with nobody assigned. Skips orders that already have a technician assignment
 * event, so a later unassign is left alone.
 */
export async function ensureUserSelfCreatorAssigned(orgId, workOrders, { skipAssigneeCheck = false } = {}) {
  const statusById = new Map()
  const candidates = (workOrders || []).filter((row) => row?.id && row.source_type === 'user_self_request')
  if (!candidates.length) return { statusById }

  let open = candidates
  if (!skipAssigneeCheck) {
    const { data: links, error } = await supabaseAdmin
      .from('manual_work_order_assignees')
      .select('work_order_id')
      .eq('org_id', orgId)
      .in('work_order_id', candidates.map((row) => row.id))
    if (error) throw error
    const assigned = new Set((links || []).map((row) => row.work_order_id))
    open = candidates.filter((row) => !assigned.has(row.id))
  }
  if (!open.length) return { statusById }

  const { data: events, error: eventError } = await supabaseAdmin
    .from('work_order_timeline')
    .select('work_order_id')
    .eq('org_id', orgId)
    .eq('event_type', 'technician_assigned')
    .in('work_order_id', open.map((row) => row.id))
  if (eventError) throw eventError
  const touched = new Set((events || []).map((row) => row.work_order_id))
  const fresh = open.filter((row) => !touched.has(row.id))
  if (!fresh.length) return { statusById }

  const requestIds = [...new Set(fresh.map((row) => row.work_request_id).filter(Boolean))]
  const profileByRequest = new Map()
  if (requestIds.length) {
    const { data: requests, error: requestError } = await supabaseAdmin
      .from('work_requests')
      .select('id, requested_by')
      .eq('org_id', orgId)
      .in('id', requestIds)
    if (requestError) throw requestError
    for (const request of requests || []) {
      if (request.requested_by) profileByRequest.set(request.id, request.requested_by)
    }
  }

  const profileByWorkOrder = new Map()
  for (const row of fresh) {
    const profileId = (row.work_request_id && profileByRequest.get(row.work_request_id))
      || row.requester_id
      || null
    if (profileId) profileByWorkOrder.set(row.id, profileId)
  }
  const employeeByProfile = await loadEmployeesByProfileIds(orgId, [...profileByWorkOrder.values()])

  const planned = []
  for (const row of fresh) {
    const profileId = profileByWorkOrder.get(row.id)
    const employee = employeeByProfile.get(profileId)
    if (!employee) continue
    planned.push({ row, profileId, employee })
  }
  if (!planned.length) return { statusById }

  const now = new Date().toISOString()
  const { error: insertError } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .upsert(
      planned.map((item) => ({
        org_id: orgId,
        work_order_id: item.row.id,
        employee_id: item.employee.id,
      })),
      { onConflict: 'work_order_id,employee_id', ignoreDuplicates: true },
    )
  if (insertError) throw insertError

  const skipAcceptance = await shouldSkipTechnicianAcceptance(
    orgId,
    workOrderFormIdForSource('user_self_request'),
  )
  const promoteIds = skipAcceptance
    ? planned.filter((item) => item.row.status === 'assigned').map((item) => item.row.id)
    : []
  if (promoteIds.length) {
    const { error: promoteError } = await supabaseAdmin
      .from('manual_work_orders')
      .update({ status: 'accepted', updated_at: now })
      .eq('org_id', orgId)
      .in('id', promoteIds)
      .eq('status', 'assigned')
    if (promoteError) throw promoteError
  }
  const promoted = new Set(promoteIds)

  const woTimeline = []
  const wrTimeline = []
  const requestIdsByStatus = new Map()
  for (const item of planned) {
    const status = promoted.has(item.row.id) ? 'accepted' : (item.row.status || 'assigned')
    statusById.set(item.row.id, status)
    const message = formatTechnicianAssignmentMessage([item.employee.name]) || 'Technician assigned.'
    woTimeline.push({
      org_id: orgId,
      work_order_id: item.row.id,
      event_type: 'technician_assigned',
      message,
      actor_id: item.profileId,
      new_status: status,
      metadata: { assignee_ids: [item.employee.id], auto_assigned_creator: true },
    })
    if (!item.row.work_request_id) continue
    wrTimeline.push({
      org_id: orgId,
      work_request_id: item.row.work_request_id,
      event_type: 'technician_assigned',
      message,
      actor_id: item.profileId,
      metadata: {
        assignee_ids: [item.employee.id],
        work_order_id: item.row.id,
        auto_assigned_creator: true,
        status,
      },
    })
    const bucket = requestIdsByStatus.get(status) || []
    bucket.push(item.row.work_request_id)
    requestIdsByStatus.set(status, bucket)
  }

  const { error: woTimelineError } = await supabaseAdmin.from('work_order_timeline').insert(woTimeline)
  if (woTimelineError) throw woTimelineError
  if (wrTimeline.length) {
    const { error: wrTimelineError } = await supabaseAdmin.from('work_request_timeline').insert(wrTimeline)
    if (wrTimelineError) throw wrTimelineError
  }

  const requestUpdates = [...requestIdsByStatus].map(([status, ids]) => (
    supabaseAdmin
      .from('work_requests')
      .update({ execution_status: status, updated_at: now })
      .eq('org_id', orgId)
      .in('id', [...new Set(ids)])
      .then(({ error }) => {
        if (error) throw error
      })
  ))
  await Promise.all(requestUpdates)

  return { statusById }
}

export async function approveWorkRequest(orgId, profileId, workRequestId, body) {
  const { data: wr, error } = await supabaseAdmin
    .from('work_requests')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .maybeSingle()

  if (error) throw error
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }

  if (wr.status === 'approved' && wr.manual_work_order_id) {
    const existing = await getWorkOrderForRequest(orgId, wr.id)
    const enriched = await enrichWorkRequest(wr)
    return {
      ...enriched,
      work_order: existing
        ? { id: existing.id, wo_number: existing.wo_number, status: existing.status }
        : { id: wr.manual_work_order_id },
    }
  }

  await assertWorkOrdersEnabled(orgId)

  if (!APPROVABLE_STATUSES.includes(wr.status)) {
    const err = new Error('This work request cannot be approved in its current status.')
    err.status = 400
    throw err
  }

  const assigneeIds = Array.isArray(body?.assigned_employee_ids)
    ? [...new Set(body.assigned_employee_ids.filter(Boolean))]
    : []

  const { workOrder, updated, woNumber, assigneeIds: linkedAssigneeIds } = await createLinkedWorkOrderFromRequest(
    orgId,
    profileId,
    wr,
    {
      assigneeIds,
      workCenter: body?.work_center,
      priority: body?.priority,
      assignmentRemarks: body?.assignment_remarks,
      plannedStartAt: body?.planned_start_at,
      plannedEndAt: body?.planned_end_at,
      plannedDurationHours: body?.planned_duration_hours,
      autoApproved: false,
    },
  )

  try {
    if (wr.requested_by) {
      await notifyUser(wr.requested_by, {
        title: 'Work request approved',
        body: `${wr.request_number} → ${woNumber}`,
        data: {
          work_request_id: wr.id,
          work_order_id: workOrder.id,
          type: 'work_request_approved',
          actor_id: profileId,
          message: body?.assignment_remarks || null,
        },
        url: '/',
      })
    }
    await notifyEmployees(orgId, linkedAssigneeIds?.length ? linkedAssigneeIds : assigneeIds, {
      title: 'Work order assigned',
      body: `${woNumber} assigned to you`,
      data: {
        work_request_id: wr.id,
        work_order_id: workOrder.id,
        type: 'work_order_assigned',
        actor_id: profileId,
        message: body?.assignment_remarks || null,
      },
      url: '/',
    })
  } catch {
    // non-blocking
  }

  try {
    // Requester and assignees already got "approved" / "assigned"; everyone else in the
    // order-to department hears that a work order now exists.
    await notifyWorkOrderGenerated(orgId, wr, {
      workOrder,
      woNumber,
      actorId: profileId,
      excludeUserIds: [wr.requested_by],
      excludeEmployeeIds: linkedAssigneeIds?.length ? linkedAssigneeIds : assigneeIds,
    })
  } catch (notifyError) {
    console.warn('Work order generated notification failed:', notifyError.message)
  }

  const enriched = await enrichWorkRequest(updated)
  return {
    ...enriched,
    work_order: { id: workOrder.id, wo_number: woNumber, status: workOrder.status },
  }
}

export async function rejectWorkRequest(orgId, profileId, workRequestId, reason) {
  const text = String(reason || '').trim()
  if (!text) {
    const err = new Error('Rejection reason is required.')
    err.status = 400
    throw err
  }

  const { data: wr, error } = await supabaseAdmin
    .from('work_requests')
    .select('id, status')
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .maybeSingle()

  if (error) throw error
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }

  if (!APPROVABLE_STATUSES.includes(wr.status)) {
    const err = new Error('This work request cannot be rejected.')
    err.status = 400
    throw err
  }

  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update({
      status: 'rejected',
      rejection_reason: text,
      updated_at: now,
    })
    .eq('id', workRequestId)
    .select('*')
    .single()

  if (updateError) throw updateError

  await addTimelineEvent(orgId, workRequestId, 'rejected', text, profileId)

  try {
    if (updated.requested_by) {
      await notifyUser(updated.requested_by, {
        title: 'Work request rejected',
        body: updated.request_number || 'Work request',
        data: {
          work_request_id: workRequestId,
          type: 'work_request_rejected',
          actor_id: profileId,
          message: text,
        },
        url: '/',
      })
    }
  } catch {
    // non-blocking
  }

  return enrichWorkRequest(updated)
}

export async function requestMoreInfo(orgId, profileId, workRequestId, message) {
  const text = String(message || '').trim()
  if (!text) {
    const err = new Error('Message is required.')
    err.status = 400
    throw err
  }

  const now = new Date().toISOString()
  const { data: updated, error } = await supabaseAdmin
    .from('work_requests')
    .update({ status: 'need_info', updated_at: now })
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .select('*')
    .maybeSingle()

  if (error) throw error
  if (!updated) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }

  await addTimelineEvent(orgId, workRequestId, 'need_info', text, profileId)

  try {
    if (updated.requested_by) {
      await notifyUser(updated.requested_by, {
        title: 'Clarification requested',
        body: updated.request_number || 'Work request',
        data: {
          work_request_id: workRequestId,
          type: 'work_request_need_info',
          actor_id: profileId,
          message: text,
        },
        url: '/',
      })
    }
  } catch {
    // non-blocking
  }

  return enrichWorkRequest(updated)
}

export async function replyToWorkRequest(orgId, profileId, workRequestId, body, { isOrgAdmin = false } = {}) {
  const text = String(body?.message || '').trim()
  if (!text) {
    const err = new Error('Reply message is required.')
    err.status = 400
    throw err
  }

  const { data: wr, error } = await supabaseAdmin
    .from('work_requests')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workRequestId)
    .maybeSingle()

  if (error) throw error
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }

  if (wr.status !== 'need_info') {
    const err = new Error('This work request is not waiting for more information.')
    err.status = 400
    throw err
  }

  if (!isOrgAdmin && wr.requested_by !== profileId) {
    const err = new Error('Only the requester can reply to this information request.')
    err.status = 403
    throw err
  }

  const extraAttachments = sanitizeTimelineAttachments(body?.attachments)
  const attachments = [
    ...(Array.isArray(wr.attachments) ? wr.attachments : []),
    ...extraAttachments,
  ]

  const moduleApprovals = await loadModuleApprovals(orgId)
  const approvalRequired = moduleApprovals.work_request !== false
  const nextStatus = resolveInitialStatus(wr.request_type, approvalRequired)
  const now = new Date().toISOString()

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update({
      status: nextStatus,
      attachments,
      updated_at: now,
    })
    .eq('id', workRequestId)
    .select('*')
    .single()

  if (updateError) throw updateError

  await addTimelineEvent(orgId, workRequestId, 'info_provided', text, profileId, {
    attachments_added: extraAttachments.length,
    attachments: extraAttachments,
  })

  try {
    await notifyWorkRequestInbox(orgId, wr, {
      title: 'Work request updated',
      body: `${wr.request_number || 'Work request'}: information provided`,
      data: {
        work_request_id: workRequestId,
        type: 'work_request_info_provided',
        actor_id: profileId,
        message: text,
      },
      url: '/',
    })
  } catch {
    // non-blocking
  }

  return enrichWorkRequest(updated)
}

async function resolveWorkRequestLocationId(orgId, wr) {
  if (wr?.equipment?.location_id) return wr.equipment.location_id
  if (wr?.order_to?.location_id) return wr.order_to.location_id
  if (wr?.order_from?.location_id) return wr.order_from.location_id
  if (wr?.requested_by) {
    const employee = await getEmployeeByProfile(orgId, wr.requested_by)
    if (employee?.location_id) return employee.location_id
  }
  return null
}

export function workRequestMatchesLocation(wr, locationId) {
  if (!locationId) return true
  if (!wr) return false
  if (wr.equipment?.location_id === locationId) return true
  if (wr.order_from?.location_id === locationId) return true
  if (wr.order_to?.location_id === locationId) return true
  return false
}

export function assertWorkRequestAccessible(wr, { profileId, locationId, isOrgAdmin = false } = {}) {
  if (!wr) {
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }
  if (wr.status === 'draft') {
    if (isOrgAdmin) return wr
    if (profileId && wr.requested_by === profileId) return wr
    const err = new Error('Work request not found.')
    err.status = 404
    throw err
  }
  if (!locationId) return wr
  if (profileId && wr.requested_by === profileId) return wr
  if (workRequestMatchesLocation(wr, locationId)) return wr
  const err = new Error('Work request not found.')
  err.status = 404
  throw err
}

const EMPTY_UUID = '00000000-0000-0000-0000-000000000000'

async function loadWorkRequestLocationIds(orgId, locationId) {
  const key = `${orgId}:${locationId}`
  const cached = wrLocationScopeCache.get(key)
  if (cached) return cached

  const [{ data: departments, error: deptError }, { data: equipment, error: equipmentError }] = await Promise.all([
    supabaseAdmin
      .from('departments')
      .select('id')
      .eq('org_id', orgId)
      .eq('location_id', locationId),
    supabaseAdmin
      .from('equipment')
      .select('id')
      .eq('org_id', orgId)
      .eq('location_id', locationId),
  ])

  if (deptError) throw deptError
  if (equipmentError) throw equipmentError

  const value = {
    departmentIds: (departments || []).map((row) => row.id),
    equipmentIds: (equipment || []).map((row) => row.id),
  }
  wrLocationScopeCache.set(key, value)
  return value
}

let wrLocationIdsRpcAvailable = true

async function loadWorkRequestIdsForLocationViaRpc(orgId, locationId) {
  if (!wrLocationIdsRpcAvailable) return null
  try {
    const { data, error } = await supabaseAdmin.rpc('org_work_request_ids_for_location', {
      p_org_id: orgId,
      p_location_id: locationId,
    })
    if (error) throw error
    if (!Array.isArray(data)) return null
    return data.filter(Boolean)
  } catch (err) {
    const message = String(err?.message || err?.code || '')
    if (/could not find the function|PGRST202|does not exist/i.test(message)) {
      wrLocationIdsRpcAvailable = false
    }
    console.error('[workRequestService] location scope RPC', err.message)
    return null
  }
}

async function applyWorkRequestLocationScope(query, orgId, locationId) {
  if (!locationId) return { query }

  const scopedIds = await loadWorkRequestIdsForLocationViaRpc(orgId, locationId)
  if (Array.isArray(scopedIds)) {
    if (!scopedIds.length) return { query: query.eq('id', EMPTY_UUID) }
    // PostgREST URL size stays safe for typical plants; fall back if enormous.
    if (scopedIds.length <= 2000) {
      return { query: query.in('id', scopedIds) }
    }
  }

  const { departmentIds, equipmentIds } = await loadWorkRequestLocationIds(orgId, locationId)
  const parts = []
  if (departmentIds.length) {
    const list = departmentIds.join(',')
    parts.push(`order_from_department_id.in.(${list})`)
    parts.push(`order_to_department_id.in.(${list})`)
  }
  if (equipmentIds.length) {
    parts.push(`equipment_id.in.(${equipmentIds.join(',')})`)
  }
  if (!parts.length) return { query: query.eq('id', EMPTY_UUID) }
  return { query: query.or(parts.join(',')) }
}

export async function listWorkRequestTechnicians(orgId, workRequestId) {
  const wr = await getWorkRequestById(orgId, workRequestId)
  if (!wr) {
    const err = new Error('Work request not found')
    err.status = 404
    throw err
  }

  const departmentId = wr.order_to_department_id || wr.order_to?.id || null
  if (!departmentId) return []

  const { data, error } = await supabaseAdmin
    .from('org_employees')
    .select(`
      id, name, emp_id, email, mobile, photo_url, department_id, location_id,
      departments!department_id ( id, name ),
      org_locations!location_id ( id, name, code )
    `)
    .eq('org_id', orgId)
    .eq('is_active', true)
    .eq('department_id', departmentId)
    .order('name')

  if (error) throw error
  return data || []
}

const WR_LIST_SELECT = `
  id, org_id, request_number, status, request_type, request_date, created_at, updated_at,
  order_from_department_id, order_to_department_id, equipment_id, requested_by,
  priority, short_description, problem_description, job_nature, is_breakdown, execution_status, manual_work_order_id, remarks, form_field_values,
  asset_hierarchy,
  order_from:departments!work_requests_order_from_department_id_fkey(id, name, location_id, all_locations),
  order_to:departments!work_requests_order_to_department_id_fkey(id, name, location_id, all_locations),
  equipment(id, name, code),
  requester:profiles!work_requests_requested_by_fkey(id, full_name, email)
`

const wrLocationScopeCache = createTtlCache({ ttlMs: 60_000, maxEntries: 200 })

const WR_SELECT = `
  *,
  order_from:departments!work_requests_order_from_department_id_fkey(id, name, location_id, all_locations),
  order_to:departments!work_requests_order_to_department_id_fkey(id, name, location_id, all_locations),
  equipment(
    id, name, code, qr_code, location_id, department_id, area_id,
    areas(id, name, code),
    departments(id, name),
    org_locations(id, name, code)
  ),
  requester:profiles!work_requests_requested_by_fkey(id, full_name, email),
  approver:profiles!work_requests_approved_by_fkey(id, full_name, email)
`

export async function enrichWorkRequest(row) {
  if (!row) return null
  const [enriched] = await enrichWorkRequests([row])
  return enriched ?? null
}

function assigneeIdsKey(ids) {
  return [...(ids || [])].filter(Boolean).map(String).sort().join(',')
}

function ensureTechnicianAssignmentEvent(timeline, technicians, { workRequestId, workOrderId, assignedAt }) {
  if (!technicians.length) return timeline
  const message = formatTechnicianAssignmentMessage(technicians.map((tech) => tech.name))
  if (!message) return timeline

  const currentKey = assigneeIdsKey(technicians.map((tech) => tech.id))
  const latest = [...timeline].reverse().find((event) => event.event_type === 'technician_assigned')
  const latestKey = assigneeIdsKey(latest?.metadata?.assignee_ids)
  const generic = !latest?.message || latest.message === 'Technician(s) assigned.'

  if (latest && (latestKey === currentKey || (!latestKey && generic))) {
    if (!generic && latest.message === message) return timeline
    if (!generic && latestKey === currentKey) return timeline
    return timeline.map((event) => (
      event === latest
        ? {
          ...event,
          message,
          metadata: { ...(event.metadata || {}), assignee_ids: technicians.map((tech) => tech.id) },
        }
        : event
    ))
  }

  const event = {
    id: `technician-assigned-${workOrderId || workRequestId}`,
    work_request_id: workRequestId,
    event_type: 'technician_assigned',
    message,
    actor_id: null,
    actor: technicians.length === 1 ? { name: technicians[0].name, department: null } : null,
    metadata: { assignee_ids: technicians.map((tech) => tech.id) },
    created_at: assignedAt || new Date().toISOString(),
  }
  return [...timeline, event].sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime(),
  )
}

async function enrichWorkRequests(rows, { lean = false } = {}) {
  if (!rows?.length) return []

  const workRequestIds = rows.map((row) => row.id)
  const manualWorkOrderIds = [...new Set(
    rows.map((row) => row.manual_work_order_id).filter(Boolean),
  )]

  const [timelineResult, assigneeResult, woResult] = await Promise.all([
    lean
      ? Promise.resolve({ data: [], error: null })
      : supabaseAdmin
        .from('work_request_timeline')
        .select('id, work_request_id, event_type, message, actor_id, metadata, created_at')
        .in('work_request_id', workRequestIds)
        .order('created_at', { ascending: true }),
    manualWorkOrderIds.length
      ? supabaseAdmin
        .from('manual_work_order_assignees')
        .select('work_order_id, employee_id, created_at, org_employees(id, name, emp_id, photo_url)')
        .in('work_order_id', manualWorkOrderIds)
      : Promise.resolve({ data: [], error: null }),
    manualWorkOrderIds.length
      ? supabaseAdmin
        .from('manual_work_orders')
        .select('id, wo_number, status, work_center, priority')
        .in('id', manualWorkOrderIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (timelineResult.error) throw timelineResult.error
  if (assigneeResult.error) throw assigneeResult.error
  if (woResult.error) throw woResult.error

  const orgId = rows[0]?.org_id
  const requesterIds = [...new Set(rows.map((row) => row.requested_by).filter(Boolean))]
  const actorIds = [...new Set(
    (timelineResult.data || []).map((event) => event.actor_id).filter(Boolean),
  )]
  const peopleIds = [...new Set([...requesterIds, ...actorIds])]
  const peopleById = peopleIds.length
    ? await loadTimelineActors(orgId, peopleIds)
    : new Map()

  const timelineByRequest = new Map()
  for (const event of timelineResult.data || []) {
    if (!timelineByRequest.has(event.work_request_id)) {
      timelineByRequest.set(event.work_request_id, [])
    }
    timelineByRequest.get(event.work_request_id).push({
      ...event,
      actor: event.actor_id ? (peopleById.get(event.actor_id) || null) : null,
    })
  }

  const assigneesByWorkOrder = new Map()
  const assignedAtByWorkOrder = new Map()
  for (const link of assigneeResult.data || []) {
    if (!assigneesByWorkOrder.has(link.work_order_id)) {
      assigneesByWorkOrder.set(link.work_order_id, [])
    }
    if (link.org_employees) {
      assigneesByWorkOrder.get(link.work_order_id).push(link.org_employees)
    }
    if (link.created_at) {
      const previous = assignedAtByWorkOrder.get(link.work_order_id)
      if (!previous || link.created_at > previous) {
        assignedAtByWorkOrder.set(link.work_order_id, link.created_at)
      }
    }
  }

  const photoPaths = []
  for (const list of assigneesByWorkOrder.values()) {
    for (const employee of list) {
      if (employee?.photo_url) photoPaths.push(employee.photo_url)
    }
  }
  if (photoPaths.length) {
    const signed = await getSignedUrls('org-assets', photoPaths)
    for (const list of assigneesByWorkOrder.values()) {
      for (const employee of list) {
        if (employee?.photo_url) {
          employee.photo_signed_url = signed.get(employee.photo_url) || null
        }
      }
    }
  }

  const woById = new Map((woResult.data || []).map((wo) => [wo.id, wo]))

  const enriched = rows.map((row) => {
    const linkedWo = row.manual_work_order_id ? woById.get(row.manual_work_order_id) : null
    const requester = row.requested_by
      ? (peopleById.get(row.requested_by) || row.requester || null)
      : row.requester || null
    const assignedTechnicians = row.manual_work_order_id
      ? (assigneesByWorkOrder.get(row.manual_work_order_id) || [])
      : []
    const timeline = lean
      ? []
      : ensureTechnicianAssignmentEvent(timelineByRequest.get(row.id) || [], assignedTechnicians, {
        workRequestId: row.id,
        workOrderId: row.manual_work_order_id,
        assignedAt: row.manual_work_order_id
          ? assignedAtByWorkOrder.get(row.manual_work_order_id)
          : null,
      })
    return {
      ...row,
      requester,
      timeline,
      assigned_technicians: assignedTechnicians,
      is_breakdown_label: row.is_breakdown ? 'Yes' : 'No',
      job_nature_label: row.job_nature || (row.is_breakdown ? 'Breakdown' : null),
      linked_work_order: linkedWo
        ? {
          id: linkedWo.id,
          wo_number: linkedWo.wo_number,
          status: linkedWo.status,
          work_center: linkedWo.work_center,
          priority: linkedWo.priority,
        }
        : null,
    }
  })

  return attachPendingApprovers(orgId, enriched)
}

const WR_TEXT_FILTERS = {
  wr_number: 'request_number',
  request_number: 'request_number',
  type: 'request_type',
  problem: 'short_description',
  description: 'short_description',
  priority: 'priority',
  status: 'status',
  job_nature: 'job_nature',
  remarks: 'remarks',
}

const WR_RANGE_FILTERS = {
  request_date_from: (query, value) => query.gte('request_date', value),
  request_date_to: (query, value) => query.lte('request_date', `${value}T23:59:59.999`),
}

const WR_SORT_COLUMNS = {
  ...WR_TEXT_FILTERS,
  request_date: 'request_date',
}

const WR_RELATION_FILTERS = new Set([
  'from', 'order_from', 'to', 'order_to', 'equipment', 'requester', 'work_order', 'assigned',
])

async function lookupOrgIds(table, orgId, column, value) {
  const pattern = ilikePattern(value)
  if (!pattern) return []
  const { data, error } = await supabaseAdmin
    .from(table)
    .select('id')
    .eq('org_id', orgId)
    .ilike(column, pattern)
    .limit(300)
  if (error) throw error
  return (data || []).map((row) => row.id)
}

async function applyWorkRequestRelationFilters(query, orgId, filters = {}) {
  let next = query
  const from = filters.from || filters.order_from
  if (from) next = restrictToIds(next, 'order_from_department_id', await lookupOrgIds('departments', orgId, 'name', from))
  const to = filters.to || filters.order_to
  if (to) next = restrictToIds(next, 'order_to_department_id', await lookupOrgIds('departments', orgId, 'name', to))
  if (filters.equipment) {
    next = restrictToIds(next, 'equipment_id', await lookupOrgIds('equipment', orgId, 'name', filters.equipment))
  }
  if (filters.requester) {
    const pattern = ilikePattern(filters.requester)
    if (pattern) {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('org_id', orgId)
        .or(`full_name.ilike.${pattern},email.ilike.${pattern}`)
        .limit(300)
      if (error) throw error
      next = restrictToIds(next, 'requested_by', (data || []).map((row) => row.id))
    }
  }
  if (filters.work_order) {
    next = restrictToIds(next, 'manual_work_order_id', await lookupOrgIds('manual_work_orders', orgId, 'wo_number', filters.work_order))
  }
  if (filters.assigned) {
    const employeeIds = await lookupOrgIds('org_employees', orgId, 'name', filters.assigned)
    if (!employeeIds.length) {
      next = restrictToIds(next, 'manual_work_order_id', [])
    } else {
      const { data, error } = await supabaseAdmin
        .from('manual_work_order_assignees')
        .select('work_order_id')
        .eq('org_id', orgId)
        .in('employee_id', employeeIds)
        .limit(500)
      if (error) throw error
      next = restrictToIds(next, 'manual_work_order_id', (data || []).map((row) => row.work_order_id))
    }
  }
  return { query: next }
}

function textOnlyFilters(filters = {}) {
  return Object.fromEntries(
    Object.entries(filters).filter(([key]) => !WR_RELATION_FILTERS.has(key)),
  )
}

async function scopeWorkRequestQuery(query, orgId, filter, {
  profileId,
  departmentId,
  locationId,
  search,
  isOrgAdmin = false,
}) {
  let next = query
  if (filter === 'drafts') {
    // Drafts are private to the creator; company/org admins can see all.
    if (!isOrgAdmin) {
      next = profileId
        ? next.eq('requested_by', profileId)
        : next.eq('requested_by', EMPTY_UUID)
    }
  } else if (filter === 'my' && profileId) {
    next = next.eq('requested_by', profileId)
  } else if (filter === 'outgoing') {
    // Match tab badges: without a department there is no outgoing queue.
    next = departmentId
      ? next.eq('order_from_department_id', departmentId)
      : next.eq('id', EMPTY_UUID)
  } else if (filter === 'incoming') {
    // Match tab badges: without a department there is no incoming queue.
    next = departmentId
      ? next.eq('order_to_department_id', departmentId)
      : next.eq('id', EMPTY_UUID)
  }
  if (filter !== 'my' && filter !== 'drafts') {
    const scoped = await applyWorkRequestLocationScope(next, orgId, locationId)
    next = scoped.query
  }
  return { query: applyIlikeSearch(next, search, ['request_number', 'short_description', 'status']) }
}

export async function countWorkRequestTabs(orgId, {
  profileId,
  departmentId,
  locationId = null,
  isOrgAdmin = false,
} = {}) {
  const tabs = ['my', 'incoming', 'outgoing', 'all', 'drafts']
  const entries = await Promise.all(tabs.map(async (filter) => {
    if ((filter === 'incoming' || filter === 'outgoing') && !departmentId) {
      return [filter, 0]
    }
    let query = supabaseAdmin
      .from('work_requests')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
    query = filter === 'drafts'
      ? query.eq('status', 'draft')
      : query.neq('status', 'draft')
    query = (await scopeWorkRequestQuery(query, orgId, filter, {
      profileId,
      departmentId,
      locationId,
      isOrgAdmin,
    })).query
    const { count, error } = await query
    if (error) throw error
    return [filter, count || 0]
  }))
  return Object.fromEntries(entries)
}

export async function listWorkRequests(orgId, filter, {
  profileId,
  departmentId,
  locationId = null,
  isOrgAdmin = false,
  search = null,
  limit = 50,
  offset = 0,
  filters = {},
  statuses = [],
  excludeStatuses = [],
  sort = '',
  sortDir = 'desc',
} = {}) {
  let query = supabaseAdmin
    .from('work_requests')
    .select(WR_LIST_SELECT, { count: 'exact' })
    .eq('org_id', orgId)

  query = (await scopeWorkRequestQuery(query, orgId, filter, {
    profileId, departmentId, locationId, search, isOrgAdmin,
  })).query
  query = applyMappedFilters(query, textOnlyFilters(filters), { ...WR_TEXT_FILTERS, ...WR_RANGE_FILTERS })
  query = (await applyWorkRequestRelationFilters(query, orgId, filters)).query
  if (filter === 'drafts') {
    query = query.eq('status', 'draft')
  } else {
    const displayFilter = applyWorkRequestDisplayStatusFilter(query, statuses)
    query = displayFilter.query
    if (!displayFilter.applied) {
      query = applyStatusSelection(query, {
        statuses,
        excludeStatuses,
        defaultExclude: ['draft'],
      })
    }
  }
  query = applyMappedSort(query, sort, sortDir, WR_SORT_COLUMNS, (sorted) => (
    sorted.order('request_date', { ascending: false })
  ))
  query = query.range(offset, offset + limit - 1)

  const countArgs = {
    p_org_id: orgId,
    p_filter: filter || 'all',
    p_profile_id: profileId || null,
    p_department_id: departmentId || null,
    p_location_id: locationId || null,
    p_search: search ? String(search).trim() || null : null,
  }

  const [{ data, error, count }, status_counts] = await Promise.all([
    query,
    // Incoming/outgoing without a department match the empty tab badge.
    ((filter === 'incoming' || filter === 'outgoing') && !departmentId)
      ? Promise.resolve([])
      : countStatusesViaRpc(
        'count_work_request_effective_statuses',
        countArgs,
        () => countWorkRequestEffectiveStatusesFallback({
          orgId,
          filter,
          profileId,
          departmentId,
          locationId,
          search,
          isOrgAdmin,
        }),
      ),
  ])
  if (error) throw error

  const rows = await fillWorkRequestShortDescriptions(
    orgId,
    await attachFormFieldValueMaps(
      orgId,
      'work_request.create',
      await enrichWorkRequests(data || [], { lean: true }),
    ),
  )
  return listEnvelope(rows, { total: count || 0, limit, offset, status_counts })
}

/** Page status+execution_status and tally SQL-aligned effective keys when RPC is missing. */
async function countWorkRequestEffectiveStatusesFallback({
  orgId,
  filter,
  profileId,
  departmentId,
  locationId,
  search,
  isOrgAdmin = false,
}) {
  const map = new Map()
  const pageSize = 1000
  let from = 0
  for (;;) {
    let q = supabaseAdmin
      .from('work_requests')
      .select('status, execution_status')
      .eq('org_id', orgId)
    if (filter === 'drafts') {
      q = q.eq('status', 'draft')
      if (!isOrgAdmin) {
        q = profileId ? q.eq('requested_by', profileId) : q.eq('requested_by', EMPTY_UUID)
      }
    } else {
      q = q.neq('status', 'draft')
      if (filter === 'my' && profileId) q = q.eq('requested_by', profileId)
      else if (filter === 'outgoing') {
        q = departmentId
          ? q.eq('order_from_department_id', departmentId)
          : q.eq('id', EMPTY_UUID)
      } else if (filter === 'incoming') {
        q = departmentId
          ? q.eq('order_to_department_id', departmentId)
          : q.eq('id', EMPTY_UUID)
      }
      if (filter !== 'my') {
        const scoped = await applyWorkRequestLocationScope(q, orgId, locationId)
        q = scoped.query
      }
    }
    q = applyIlikeSearch(q, search, ['request_number', 'short_description', 'status'])
    const { data, error } = await q.range(from, from + pageSize - 1)
    if (error) throw error
    const rows = data || []
    for (const row of rows) {
      const key = workRequestEffectiveStatusKeyFromColumns(row.status, row.execution_status)
      if (!key) continue
      map.set(key, (map.get(key) || 0) + 1)
    }
    if (rows.length < pageSize) break
    from += pageSize
    if (from >= 100_000) break
  }
  return [...map.entries()].map(([status, count]) => ({ status, count }))
}

export async function getWorkRequestById(orgId, id) {
  const { data, error } = await supabaseAdmin
    .from('work_requests')
    .select(WR_SELECT)
    .eq('org_id', orgId)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  if (!data) return null
  const enriched = await enrichWorkRequest(data)
  const detailed = await attachWorkRequestDetailFields(orgId, enriched)
  const [withShortDescription] = await fillWorkRequestShortDescriptions(orgId, [detailed])
  const row = withShortDescription || detailed
  if (!row) return null

  let approver = row.approver || null
  if (row.approved_by) {
    const actors = await loadTimelineActors(orgId, [row.approved_by])
    approver = actors.get(row.approved_by) || approver
  }

  return {
    ...row,
    pending_approvers: row.pending_approvers || await loadPendingApproversForRequest(orgId, row),
    approver,
  }
}

function formatStoredFieldValue(value) {
  if (value == null || value === '') return ''
  if (Array.isArray(value)) return value.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ')
  if (typeof value === 'object') {
    if (value.label != null) return String(value.label)
    if (value.name != null) return String(value.name)
    if (Array.isArray(value.values)) {
      return value.values.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ')
    }
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

async function attachWorkRequestDetailFields(orgId, row) {
  if (!row) return null

  let assetHierarchy = Array.isArray(row.asset_hierarchy) ? [...row.asset_hierarchy] : []
  if (row.equipment_id) {
    try {
      const live = await buildAssetHierarchy(orgId, row.equipment_id)
      if (live.length) assetHierarchy = live
    } catch {
      // keep stored hierarchy
    }
  }

  const [layout, catalogFields, layoutValues] = await Promise.all([
    loadRuntimeFormLayout(orgId, 'work_request.create'),
    loadOrgCatalogFields(orgId),
    listFormFieldValues(orgId, 'work_request.create', row.id),
  ])

  const catalogById = new Map((catalogFields || []).map((item) => [String(item.id), item]))
  const layoutFieldRows = []
  const skipBindKeys = new Set([
    'request_type',
    'order_from_department_id',
    'order_to_department_id',
    'equipment_id',
    'area_id',
  ])

  for (const field of layout?.fields || []) {
    const parsed = parseLayoutId(field.id)
    if (parsed.kind === 'system') continue
    if (field.bindKey && skipBindKeys.has(field.bindKey)) continue
    if (field.masterSource === 'equipment' || field.masterSource === 'areas' || field.masterSource === 'departments') {
      continue
    }
    if (parsed.kind === 'master' && ['equipment', 'areas', 'departments', 'locations'].includes(parsed.value)) {
      continue
    }

    const catalog = parsed.kind === 'catalog' ? catalogById.get(parsed.value) : null
    if (catalog?.field_source === 'equipment') continue
    const rawKey = parsed.kind === 'catalog' ? parsed.value : field.id
    const stored = layoutValues[rawKey] ?? layoutValues[field.id] ?? layoutValues[catalogIdSafe(field.id)]
    const display = formatStoredFieldValue(stored)
    if (!display) continue

    const master = getMasterSource(field.masterSource || (parsed.kind === 'master' ? parsed.value : ''))
    layoutFieldRows.push({
      id: field.id,
      label: field.label || catalog?.name || master?.label || parsed.value,
      value: display,
    })
  }

  // Also include any saved values not covered by layout (legacy / removed fields)
  const usedKeys = new Set()
  for (const field of layout?.fields || []) {
    const parsed = parseLayoutId(field.id)
    usedKeys.add(field.id)
    if (parsed.kind === 'catalog') usedKeys.add(parsed.value)
  }
  for (const [fieldId, stored] of Object.entries(layoutValues || {})) {
    if (usedKeys.has(fieldId)) continue
    const catalog = catalogById.get(String(fieldId))
    if (catalog?.field_source === 'equipment') continue
    const display = formatStoredFieldValue(stored)
    if (!display) continue
    layoutFieldRows.push({
      id: fieldId,
      label: catalog?.name || fieldId,
      value: display,
    })
  }

  const breakdownValues = row.form_field_values && typeof row.form_field_values === 'object'
    ? row.form_field_values
    : {}
  const breakdownFields = []
  for (const [fieldId, stored] of Object.entries(breakdownValues)) {
    const display = formatStoredFieldValue(stored)
    if (!display) continue
    const catalog = catalogById.get(String(fieldId))
    breakdownFields.push({
      id: fieldId,
      label: catalog?.name || fieldId,
      value: display,
    })
  }
  breakdownFields.sort((a, b) => {
    const aOrder = catalogById.get(String(a.id))?.sort_order ?? 9999
    const bOrder = catalogById.get(String(b.id))?.sort_order ?? 9999
    return aOrder - bOrder
  })

  if (!String(row.job_nature || '').trim()) {
    const fromLayout = layoutFieldRows.find((item) => /job\s*nature/i.test(String(item.label || '')))
    if (fromLayout?.value) row.job_nature = fromLayout.value
  }

  const equipment = row.equipment
    ? {
      ...row.equipment,
      area_name: row.equipment.areas?.name || row.equipment.area_name || null,
      department_name: row.equipment.departments?.name || null,
      location_name: row.equipment.org_locations?.name || null,
    }
    : null

  return {
    ...row,
    equipment,
    asset_hierarchy: assetHierarchy,
    layout_fields: layoutFieldRows,
    breakdown_fields: breakdownFields,
    field_values: {
      ...(row.field_values || {}),
      ...(layoutValues || {}),
    },
  }
}

function catalogIdSafe(id) {
  const value = String(id || '')
  return value.startsWith('catalog:') ? value.slice('catalog:'.length) : value
}

export async function saveWorkRequestChecklist(orgId, requestId, values = {}) {
  const request = await getWorkRequestById(orgId, requestId)
  const fields = request.checklist_snapshot?.fields || []
  if (!fields.length) {
    const err = new Error('This work request has no checklist.')
    err.status = 400
    throw err
  }
  const next = values && typeof values === 'object' ? values : {}
  const { data, error } = await supabaseAdmin
    .from('work_requests')
    .update({ checklist_values: next, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', requestId)
    .select('id, checklist_values')
    .single()
  if (error) throw error
  return data
}
