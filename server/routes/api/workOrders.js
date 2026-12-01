import { Router } from 'express'
import { verifyAuth } from '../../middleware/auth.js'
import { requireOrgAccess, assertOrgOwnership } from '../../middleware/orgAccess.js'
import {
  requireModulePermission,
  requireAnyModulePermission,
  loadOrgPermissions,
} from '../../middleware/modulePermission.js'
import { supabaseAdmin } from '../../services/supabase.js'
import { assertChecklistForForm, snapshotChecklistTemplate } from '../../lib/checklistService.js'
import {
  canViewAssociatedWorkRecord,
  getScopedLocationId,
  hasModulePermission,
  isOrgAdminAccessRoleName,
} from '../../lib/orgPermissions.js'
import {
  canClaimWorkOrderAssignment,
  canPatchDepartmentTechnicianAssignment,
  employeeMatchesDepartmentAssignment,
  resolveAssignmentActionFlags,
} from '../../lib/workOrderAssignmentActions.js'
import { getSignedUrl, getSignedUrls } from '../../lib/signedUrlCache.js'
import { plainTextFromRich } from '../../lib/richText.js'
import {
  applyIlikeSearch,
  applyMappedFilters,
  applyMappedSort,
  applyStatusSelection,
  listEnvelope,
  parseListControls,
  sendExcel,
} from '../../lib/listQuery.js'
import { withCatalogColumns } from '../../lib/csvExportColumns.js'
import { formatDisplayDate } from '../../lib/displayDate.js'
import { countStatusesViaRpc, parseStatusCountPayload, rpcJson, isMissingRpcError } from '../../lib/statusCounts.js'
import {
  isCompletedProgressStatus,
  lifecycleProgressPatchForTransition,
  resolveProgressPercent,
} from '../../lib/statusProgress.js'
import { loadTimelineActors } from '../../lib/timelineActors.js'
import { listOrgStatuses } from '../../lib/orgStatusService.js'
import {
  generateWorkOrderNumber,
  displayWorkOrderNumber,
  addWorkOrderTimelineEvent,
  addWorkOrderAuditEntry,
  recordTechnicianAssignment,
  updateWorkOrderLifecycle,
  loadWorkOrderTimeline,
  WO_OPEN_LIST_STATUSES,
  WO_ASSIGNED_LIST_STATUSES,
  allowedPermitTypeValues,
} from '../../lib/workOrderService.js'
import { getAllowedNextWorkOrderStatuses } from '../../lib/orgStatusService.js'
import { assertChecklistSelected, loadOrgProcessSkips, maybePromoteAssignedToAccepted } from '../../lib/formSkips.js'
import { workOrderFormIdForSource } from '../../lib/workOrderForms.js'
import {
  SCHEDULED_WO_SOURCE,
  MANUAL_WO_SOURCE,
  isScheduledWorkOrder,
  excludeScheduledWorkOrders,
  onlyManualOriginWorkOrders,
  assertCanEditWorkOrderContent,
  isWorkOrderAdminOnlyStatus,
} from '../../lib/workOrderOrigin.js'
import {
  UNASSIGNED_EXCLUDED_STATUSES,
  isInOrderToTabScope,
  orderToTabOrFilter,
} from '../../lib/workOrderTabVisibility.js'

const UNASSIGNED_EXCLUDED_STATUS_LIST = [...UNASSIGNED_EXCLUDED_STATUSES]
const IN_QUERY_CHUNK_SIZE = 200

async function selectInChunks(ids, runChunk, chunkSize = IN_QUERY_CHUNK_SIZE) {
  const unique = [...new Set((ids || []).filter(Boolean))]
  if (!unique.length) return []
  if (unique.length <= chunkSize) {
    const { data, error } = await runChunk(unique)
    if (error) throw error
    return data || []
  }
  const batches = []
  for (let i = 0; i < unique.length; i += chunkSize) {
    batches.push(unique.slice(i, i + chunkSize))
  }
  const results = await Promise.all(batches.map(async (chunk) => {
    const { data, error } = await runChunk(chunk)
    if (error) throw error
    return data || []
  }))
  return results.flat()
}

function hasOrderToTabAccess(employee, session) {
  return Boolean(employee || session?.is_org_admin)
}
import { actorsFromRequest, loadFillershipRecord } from '../../lib/formFillershipRecord.js'
import { isOrderFromOnlyViewer } from '../../lib/formFillership.js'
import { listWorkOrderFollowUpTasks } from '../../lib/workOrderFollowUps.js'
import { resolveJobNatureChoiceList } from '../../lib/formFieldMasters.js'
import {
  applyAssignmentNatureChange,
  buildAssetHierarchy,
  ensureUserSelfCreatorAssigned,
} from '../../lib/workRequestService.js'
import {
  listWorkOrderDailyLogs,
  startWorkOrderDay,
  updateWorkOrderDailyLog,
  endWorkOrderDay,
  DAILY_LOG_ACTIVE_STATUSES,
  DAILY_LOG_READONLY_STATUSES,
} from '../../lib/workOrderDailyLogService.js'
import { buildWorkOrdersTemplate } from '../../lib/workOrderBulkService.js'
import { bufferFromBase64Upload, excelFilePayload } from '../../lib/excelTemplate.js'
import { enqueueOrRunBulkImport, sendBulkImportResponse, wantsSyncImport } from '../../lib/bulkImportEnqueue.js'
import {
  clipToLimit,
  clipTrimmedToLimit,
  getTextFieldLimitsMap,
  limitKeyFromField,
} from '../../lib/textFieldLimits.js'
import {
  enforceWorkRecordClone,
  MANUAL_WO_CLONE_COMPARE_KEYS,
  MANUAL_WO_CLONE_UNIQUE_KEYS,
  toManualWorkOrderCloneComparable,
} from '../../lib/workRecordClone.js'

const router = Router()

const canReadWorkOrders = requireModulePermission('work_orders', 'read')

function requireWorkRecordView(req, res, next) {
  if (canViewAssociatedWorkRecord(req.orgPermissions)) return next()
  return res.status(403).json({ error: 'You do not have permission to view this record' })
}
const canCreateWorkOrders = requireModulePermission('work_orders', 'create')
const canUpdateWorkOrders = requireModulePermission('work_orders', 'update')
const canDeleteWorkOrders = requireModulePermission('work_orders', 'delete')
const canManageFormSettings = requireModulePermission('work_orders', 'update')
const canApproveWorkOrders = requireAnyModulePermission([
  ['work_orders_approve', 'update'],
  ['work_orders_received', 'update'],
  ['work_orders_received', 'read'],
  ['work_orders', 'update'],
  ['work_orders', 'read'],
  ['work_request_approve', 'update'],
])
const OPTION_FIELD_TYPES = new Set(['dropdown', 'radio', 'checkbox'])

router.use(verifyAuth, requireOrgAccess, loadOrgPermissions)

function parsePagination(query, { defaultLimit = 50, maxLimit = 200 } = {}) {
  const rawLimit = Number(query.limit)
  const rawOffset = Number(query.offset)
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(maxLimit, rawLimit))
    : defaultLimit
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0
  return { limit, offset }
}

async function loadOrgWorkOrderFields(orgId) {
  const [assetResult, equipmentResult] = await Promise.all([
    supabaseAdmin
      .from('asset_fields')
      .select('*')
      .eq('org_id', orgId)
      .order('sort_order')
      .order('name'),
    supabaseAdmin
      .from('equipment_fields')
      .select('*')
      .eq('org_id', orgId)
      .order('sort_order')
      .order('name'),
  ])

  if (assetResult.error) throw assetResult.error
  if (equipmentResult.error) throw equipmentResult.error

  const byId = new Map()
  for (const row of assetResult.data || []) byId.set(row.id, { ...row, field_source: 'asset' })
  for (const row of equipmentResult.data || []) {
    // Sections are shared and stored in asset_fields. Keep legacy equipment
    // sections only when the migration has not copied the id yet.
    if (row.kind === 'section' && byId.has(row.id)) continue
    byId.set(row.id, { ...row, field_source: 'equipment' })
  }

  return [...byId.values()]
}

function enrichWorkOrderFields(rows) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const childrenByParent = new Map()
  for (const row of rows) {
    if (row.kind === 'child' && row.parent_id && row.is_active !== false) {
      if (!childrenByParent.has(row.parent_id)) childrenByParent.set(row.parent_id, [])
      childrenByParent.get(row.parent_id).push(row)
    }
  }

  return rows.map((row) => {
    const section = row.section_id ? byId.get(row.section_id) : null
    const parent = row.parent_id ? byId.get(row.parent_id) : null
    const sectionFromParent = parent?.section_id ? byId.get(parent.section_id) : null
    const children = row.kind === 'parent' ? (childrenByParent.get(row.id) || []) : []

    return {
      ...row,
      section_name: section?.name || sectionFromParent?.name || null,
      parent_name: parent?.name || null,
      dropdown_options: OPTION_FIELD_TYPES.has(row.field_type)
        ? children.map((c) => c.name)
        : undefined,
    }
  })
}

async function loadFieldSettings(orgId) {
  const { data, error } = await supabaseAdmin
    .from('work_order_field_settings')
    .select('field_id, is_visible')
    .eq('org_id', orgId)

  if (error) throw error
  return new Map((data || []).map((row) => [row.field_id, row.is_visible]))
}

function isFieldVisible(field, settingsMap) {
  if (field.is_active === false) return false
  if (settingsMap.has(field.id)) return settingsMap.get(field.id)
  return true
}

function buildFormSchema(fields, settingsMap) {
  const enriched = enrichWorkOrderFields(fields)
  const sections = enriched
    .filter((f) => f.kind === 'section')
    .filter((f) => isFieldVisible(f, settingsMap))
    .map((section) => {
      const parents = enriched
        .filter((f) => f.kind === 'parent' && f.section_id === section.id)
        .filter((f) => isFieldVisible(f, settingsMap))
        .map((parent) => ({
          id: parent.id,
          name: parent.name,
          field_type: parent.field_type,
          field_source: parent.field_source || 'asset',
          sort_order: parent.sort_order,
          is_visible: true,
          is_required: Boolean(parent.is_required),
          dropdown_options: parent.dropdown_options || [],
          depends_on_parent_id: parent.depends_on_parent_id || null,
          depends_on_option: parent.depends_on_option || null,
        }))
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))

      return {
        id: section.id,
        name: section.name,
        sort_order: section.sort_order,
        is_visible: true,
        icon_path: section.icon_path || null,
        fields: parents,
      }
    })
    .filter((section) => section.fields.length > 0)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))

  return { sections }
}

async function attachSectionIconUrls(schema) {
  const sections = await Promise.all((schema.sections || []).map(async (section) => {
    if (!section.icon_path) return section
    const signedUrl = await getSignedUrl('org-assets', section.icon_path)
    if (!signedUrl) return section
    return { ...section, icon_signed_url: signedUrl }
  }))
  return { sections }
}

function buildAllowedFieldsMap(schema) {
  const allowedFields = new Map()
  for (const section of schema.sections) {
    for (const field of section.fields) {
      allowedFields.set(field.id, field)
    }
  }
  return allowedFields
}

async function upsertWorkOrderValues(orgId, workOrderId, values, allowedFields) {
  const limits = await getTextFieldLimitsMap(orgId)
  const valueRows = []
  for (const [fieldId, raw] of Object.entries(values)) {
    if (!allowedFields.has(fieldId)) continue
    const field = allowedFields.get(fieldId)
    const fieldType = typeof field === 'string' ? field : field.field_type
    const normalized = normalizeValue(fieldType, raw)
    const limitKey = typeof field === 'string' ? null : limitKeyFromField(field)
    if (limitKey && normalized.value_text != null) {
      normalized.value_text = clipToLimit(limits, limitKey, normalized.value_text)
    }
    if (normalized.value_text === null && normalized.value_json === null) continue
    valueRows.push({
      org_id: orgId,
      work_order_id: workOrderId,
      field_id: fieldId,
      ...normalized,
      updated_at: new Date().toISOString(),
    })
  }

  if (!valueRows.length) return 0

  const { error } = await supabaseAdmin
    .from('manual_work_order_values')
    .upsert(valueRows, { onConflict: 'work_order_id,field_id' })

  if (error) throw error
  return valueRows.length
}

function buildSettingsList(fields, settingsMap) {
  const enriched = enrichWorkOrderFields(fields)
  const sections = enriched.filter((f) => f.kind === 'section' && f.is_active !== false)
  const parents = enriched.filter((f) => f.kind === 'parent' && f.is_active !== false)

  return sections
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((section) => ({
      id: section.id,
      name: section.name,
      kind: 'section',
      is_visible: isFieldVisible(section, settingsMap),
      fields: parents
        .filter((p) => p.section_id === section.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
        .map((parent) => ({
          id: parent.id,
          name: parent.name,
          kind: 'parent',
          field_type: parent.field_type,
          field_source: parent.field_source || 'asset',
          is_visible: isFieldVisible(parent, settingsMap),
        })),
    }))
}

/** Reorder active form sections; inactive sections keep their relative slots. */
async function reorderWorkOrderSections(orgId, orderedSectionIds) {
  if (!Array.isArray(orderedSectionIds) || !orderedSectionIds.length) {
    throw Object.assign(new Error('section_ids array is required'), { status: 400 })
  }

  const fields = await loadOrgWorkOrderFields(orgId)
  const sections = fields
    .filter((f) => f.kind === 'section')
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))

  const activeSections = sections.filter((s) => s.is_active !== false)
  const activeSet = new Set(activeSections.map((s) => s.id))

  if (orderedSectionIds.length !== activeSections.length) {
    throw Object.assign(new Error('Reorder must include all form sections'), { status: 400 })
  }
  if (orderedSectionIds.some((id) => !activeSet.has(id))) {
    throw Object.assign(new Error('Invalid section id in order'), { status: 400 })
  }

  const queue = [...orderedSectionIds]
  const finalIds = []
  for (const section of sections) {
    if (activeSet.has(section.id)) {
      finalIds.push(queue.shift())
    } else {
      finalIds.push(section.id)
    }
  }

  const byId = new Map(sections.map((section) => [section.id, section]))
  const now = new Date().toISOString()
  for (let i = 0; i < finalIds.length; i++) {
    const section = byId.get(finalIds[i])
    if (!section) continue
    const table = section.field_source === 'equipment' ? 'equipment_fields' : 'asset_fields'
    const { error } = await supabaseAdmin
      .from(table)
      .update({ sort_order: i, updated_at: now })
      .eq('id', section.id)
      .eq('org_id', orgId)
      .eq('kind', 'section')
    if (error) throw error
  }
}

async function getEmployeeByProfile(orgId, profileId, { email = null } = {}) {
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

function receivedWorkOrderOrFilter(employee, _assigneeIds, { isLocationHead } = {}) {
  return orderToTabOrFilter(employee, { isLocationHead })
}

async function receivedVisibilityArgs(orgId, profile, employee, session) {
  const profileId = profile?.id || profile || null
  const isOrgAdmin = Boolean(session?.is_org_admin)
  const isLocationHead = employee?.location_id
    ? await isLocationHeadFor(orgId, employee, employee.location_id, session)
    : false
  return {
    p_org_id: orgId,
    p_profile_id: profileId,
    p_employee_id: employee?.id || null,
    p_department_id: employee?.department_id || null,
    p_location_id: employee?.location_id || null,
    p_is_location_head: Boolean(isLocationHead),
    p_is_org_admin: isOrgAdmin,
  }
}

/** Legacy fallback when list RPC is missing — Order To (+ location head / org admin) All scope. */
async function listVisibleReceivedWorkOrderIds(orgId, profile, employee, session, { status = 'all', excludeStatuses = ['draft'] } = {}) {
  const isOrgAdmin = Boolean(session?.is_org_admin)
  if (!employee && !isOrgAdmin) return []

  let query = supabaseAdmin
    .from('manual_work_orders')
    .select('id')
    .eq('org_id', orgId)

  if (!isOrgAdmin) {
    const isLocationHead = employee?.location_id
      ? await isLocationHeadFor(orgId, employee, employee.location_id, session)
      : false
    const orFilter = receivedWorkOrderOrFilter(employee, [], { isLocationHead })
    if (!orFilter) return []
    query = query.or(orFilter)
  }

  query = excludeScheduledWorkOrders(query)
  for (const excluded of excludeStatuses || []) {
    query = query.neq('status', excluded)
  }
  query = applyWorkOrderStatusFilter(query, status)

  const { data, error } = await query
  if (error) throw error
  return (data || []).map((row) => row.id)
}

async function listUnassignedOrderToWorkOrderIds(orgId, profile, employee, session, { status = 'all' } = {}) {
  const allIds = await listVisibleReceivedWorkOrderIds(orgId, profile, employee, session, {
    status,
    excludeStatuses: UNASSIGNED_EXCLUDED_STATUS_LIST,
  })
  if (!allIds.length) return []
  const assignees = await selectInChunks(allIds, (chunk) => (
    supabaseAdmin
      .from('manual_work_order_assignees')
      .select('work_order_id')
      .eq('org_id', orgId)
      .in('work_order_id', chunk)
  ))
  const taken = new Set((assignees || []).map((row) => row.work_order_id))
  return allIds.filter((id) => !taken.has(id))
}

function buildOrderToListRpcArgs(orgId, profile, employee, session, {
  status = 'all',
  limit = 50,
  offset = 0,
  search = null,
  controls = null,
  defaultExcludeStatuses = ['draft'],
} = {}) {
  const listControls = controls || {}
  return receivedVisibilityArgs(orgId, profile, employee, session).then((visibility) => ({
    ...visibility,
    p_status: status || 'all',
    p_search: search ? String(search).trim() || null : null,
    p_limit: limit,
    p_offset: offset,
    p_exclude_statuses: listControls.statuses?.length
      ? []
      : (listControls.excludeStatuses?.length ? listControls.excludeStatuses : defaultExcludeStatuses),
    p_statuses: listControls.statuses?.length ? listControls.statuses : [],
    p_sort: listControls.sort || null,
    p_sort_dir: listControls.sortDir || 'desc',
    p_filters: listControls.filters || {},
  }))
}

async function pageVisibleReceivedWorkOrderIds(orgId, profile, employee, session, options = {}) {
  if (!hasOrderToTabAccess(employee, session)) return { ids: [], total: 0 }
  const { limit = 50, offset = 0, status = 'all' } = options
  const args = await buildOrderToListRpcArgs(orgId, profile, employee, session, options)

  const { data, error } = await supabaseAdmin.rpc('list_visible_received_work_order_ids', args)
  if (error) {
    if (!isMissingRpcError(error)) throw error
    const allIds = await listVisibleReceivedWorkOrderIds(orgId, profile, employee, session, { status })
    return {
      ids: allIds.slice(offset, offset + limit),
      total: allIds.length,
    }
  }

  const rows = data || []
  return {
    ids: rows.map((row) => row.id).filter(Boolean),
    total: Number(rows[0]?.total_count) || 0,
  }
}

async function pageUnassignedOrderToWorkOrderIds(orgId, profile, employee, session, options = {}) {
  if (!hasOrderToTabAccess(employee, session)) return { ids: [], total: 0 }
  const { limit = 50, offset = 0, status = 'all', controls = null } = options
  const mergedControls = controls
    ? {
        ...controls,
        excludeStatuses: [...new Set([
          ...(controls.excludeStatuses || []),
          ...UNASSIGNED_EXCLUDED_STATUS_LIST,
        ])],
      }
    : null
  const args = await buildOrderToListRpcArgs(orgId, profile, employee, session, {
    ...options,
    controls: mergedControls,
    defaultExcludeStatuses: UNASSIGNED_EXCLUDED_STATUS_LIST,
  })

  const { data, error } = await supabaseAdmin.rpc('list_unassigned_order_to_work_order_ids', args)
  if (error) {
    if (!isMissingRpcError(error)) throw error
    const allIds = await listUnassignedOrderToWorkOrderIds(orgId, profile, employee, session, { status })
    return {
      ids: allIds.slice(offset, offset + limit),
      total: allIds.length,
    }
  }

  const rows = data || []
  return {
    ids: rows.map((row) => row.id).filter(Boolean),
    total: Number(rows[0]?.total_count) || 0,
  }
}

async function countVisibleReceivedWorkOrders(orgId, profile, employee, session, { status = 'all' } = {}) {
  if (!hasOrderToTabAccess(employee, session)) return 0

  const args = {
    ...(await receivedVisibilityArgs(orgId, profile, employee, session)),
    p_status: status || 'all',
    p_exclude_statuses: ['draft'],
  }

  const { data, error } = await supabaseAdmin.rpc('count_visible_received_work_orders', args)
  if (error) {
    if (!isMissingRpcError(error)) throw error
    const ids = await listVisibleReceivedWorkOrderIds(orgId, profile, employee, session, { status })
    return ids.length
  }

  return Number(data) || 0
}

async function countUnassignedOrderToWorkOrders(orgId, profile, employee, session, { status = 'all' } = {}) {
  if (!hasOrderToTabAccess(employee, session)) return 0

  const args = {
    ...(await receivedVisibilityArgs(orgId, profile, employee, session)),
    p_status: status || 'all',
    p_exclude_statuses: UNASSIGNED_EXCLUDED_STATUS_LIST,
  }

  const { data, error } = await supabaseAdmin.rpc('count_unassigned_order_to_work_orders', args)
  if (error) {
    if (!isMissingRpcError(error)) throw error
    const ids = await listUnassignedOrderToWorkOrderIds(orgId, profile, employee, session, { status })
    return ids.length
  }

  return Number(data) || 0
}

/** All / Unassigned detail gate: Order To department, location head, or org admin. */
async function employeeCanViewReceivedWorkOrder(orgId, employee, workOrder, _profile, session) {
  const isOrgAdmin = Boolean(session?.is_org_admin)
  if ((!employee && !isOrgAdmin) || !workOrder) return false
  if (isScheduledWorkOrder(workOrder)) return false
  const isLocationHead = (employee && workOrder.assigned_location_id)
    ? await isLocationHeadFor(orgId, employee, workOrder.assigned_location_id, session)
    : false
  return isInOrderToTabScope(employee, workOrder, { isLocationHead, isOrgAdmin })
}

async function validateAssignedDepartment(orgId, departmentId, locationId, { fallbackLocationId = null } = {}) {
  if (!departmentId && !locationId) return null

  // Order To department can be saved without a location picker.
  // Use the department's location, or the creator's location for all-location departments.
  if (departmentId && !locationId) {
    const { data: department, error: deptLookupError } = await supabaseAdmin
      .from('departments')
      .select('id, location_id, all_locations, is_active')
      .eq('org_id', orgId)
      .eq('id', departmentId)
      .maybeSingle()

    if (deptLookupError) throw deptLookupError
    if (!department || department.is_active === false) {
      throw new Error('Order to department is invalid')
    }

    locationId = department.location_id
      || (department.all_locations ? fallbackLocationId : null)
      || null

    if (!locationId) {
      throw new Error('Order to department must belong to a location')
    }
  }

  const { data: location, error: locError } = await supabaseAdmin
    .from('org_locations')
    .select('id, name, is_active, head_employee_id')
    .eq('org_id', orgId)
    .eq('id', locationId)
    .maybeSingle()

  if (locError) throw locError
  if (!location || location.is_active === false) {
    throw new Error('Assigned location is invalid')
  }

  if (!departmentId) {
    return {
      assigned_department_id: null,
      assigned_location_id: location.id,
      assigned_department: null,
      assigned_location: {
        id: location.id,
        name: location.name,
        head_employee_id: location.head_employee_id || null,
      },
    }
  }

  const { data: department, error: deptError } = await supabaseAdmin
    .from('departments')
    .select('id, name, location_id, all_locations, is_active')
    .eq('org_id', orgId)
    .eq('id', departmentId)
    .maybeSingle()

  if (deptError) throw deptError
  if (!department || department.is_active === false) {
    throw new Error('Assigned department is invalid')
  }
  if (!department.all_locations && department.location_id && department.location_id !== locationId) {
    throw new Error('Department is not available at the selected location')
  }

  return {
    assigned_department_id: department.id,
    assigned_location_id: location.id,
    assigned_department: {
      id: department.id,
      name: department.name,
      location_id: location.id,
      location_name: location.name,
    },
    assigned_location: {
      id: location.id,
      name: location.name,
      head_employee_id: location.head_employee_id || null,
    },
  }
}

async function attachDepartmentAssignments(rows) {
  if (!rows.length) return rows

  const deptIds = [...new Set(rows.map((row) => row.assigned_department_id).filter(Boolean))]
  const locIds = [...new Set(rows.map((row) => row.assigned_location_id).filter(Boolean))]

  const [{ data: departments }, { data: locations }] = await Promise.all([
    deptIds.length
      ? supabaseAdmin.from('departments').select('id, name').in('id', deptIds)
      : Promise.resolve({ data: [] }),
    locIds.length
      ? supabaseAdmin.from('org_locations').select('id, name, head_employee_id').in('id', locIds)
      : Promise.resolve({ data: [] }),
  ])

  const deptById = new Map((departments || []).map((d) => [d.id, d]))
  const locById = new Map((locations || []).map((l) => [l.id, l]))

  return rows.map((row) => {
    const location = row.assigned_location_id ? locById.get(row.assigned_location_id) : null
    const department = row.assigned_department_id ? deptById.get(row.assigned_department_id) : null
    return {
      ...row,
      assigned_location: location
        ? {
            id: location.id,
            name: location.name,
            head_employee_id: location.head_employee_id || null,
          }
        : null,
      assigned_department: department
        ? {
            id: department.id,
            name: department.name,
            location_id: row.assigned_location_id,
            location_name: location?.name || null,
          }
        : (location && !row.assigned_department_id
          ? {
              id: null,
              name: null,
              location_id: location.id,
              location_name: location.name,
              location_only: true,
            }
          : null),
    }
  })
}

async function isLocationHeadFor(orgId, employee, locationId, session = null) {
  if (!employee?.id || !locationId) return false

  const { data, error } = await supabaseAdmin
    .from('org_locations')
    .select('id')
    .eq('org_id', orgId)
    .eq('id', locationId)
    .eq('head_employee_id', employee.id)
    .maybeSingle()

  if (error) throw error
  if (data) return true

  // Access role "Location Head" at this location (same convention as company employee flags)
  const roleName = session?.access_role?.name?.trim().toLowerCase()
  if (roleName === 'location head' && employee.location_id === locationId) {
    return true
  }

  return false
}

async function actorsForWorkOrder(req, workOrderId) {
  const formId = 'work_orders.manual'
  const record = await loadFillershipRecord(req.userProfile.org_id, formId, workOrderId)
  return actorsFromRequest(req, record, { formId })
}

async function buildAssignmentActions(orgId, detail, employee, session = null) {
  if (!detail || !employee) {
    return resolveAssignmentActionFlags({ employee, detail, session })
  }

  const isLH = await isLocationHeadFor(orgId, employee, detail.assigned_location_id, session)
  const flags = resolveAssignmentActionFlags({
    employee,
    detail,
    session,
    isLocationHead: isLH,
  })
  if (isWorkOrderAdminOnlyStatus(detail.status) && !session?.is_org_admin) {
    return {
      ...flags,
      can_reassign_as_location_head: false,
      can_assign_department_technicians: false,
      can_claim_self: false,
    }
  }
  return flags
}

async function validateAssignedEmployees(orgId, rawIds, { locationId = null, departmentId = null } = {}) {
  const ids = Array.isArray(rawIds)
    ? rawIds
    : rawIds
      ? [rawIds]
      : []

  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return []

  let query = supabaseAdmin
    .from('org_employees')
    .select('id, location_id, department_id')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .in('id', unique)

  if (locationId) {
    query = query.eq('location_id', locationId)
  }
  if (departmentId) {
    query = query.eq('department_id', departmentId)
  }

  const { data, error } = await query

  if (error) throw error
  if ((data || []).length !== unique.length) {
    throw new Error(
      departmentId
        ? 'Assignees must be active employees in the selected department'
        : locationId
          ? 'Assignees must be active employees at the selected location'
          : 'One or more assigned employees are invalid',
    )
  }
  return unique
}

function sameEmployeeIds(left, right) {
  if (left.length !== right.length) return false
  const ids = new Set(left)
  return right.every((id) => ids.has(id))
}

async function applyTechnicianAssignment(orgId, profileId, workOrder, employeeIds) {
  const ids = [...new Set((employeeIds || []).filter(Boolean))]
  const { data: existing, error } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .select('employee_id')
    .eq('org_id', orgId)
    .eq('work_order_id', workOrder.id)
  if (error) throw error
  const previousIds = (existing || []).map((row) => row.employee_id)
  await syncWorkOrderAssignees(orgId, workOrder.id, ids)
  const promoted = await promoteIfAcceptanceSkipped(orgId, workOrder, ids.length)
  if (!sameEmployeeIds(previousIds, ids)) {
    await recordTechnicianAssignment(
      orgId,
      profileId,
      { ...workOrder, status: promoted.status },
      ids,
    )
  }
  return promoted
}

async function syncWorkOrderAssignees(orgId, workOrderId, employeeIds) {
  const { error: deleteError } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .delete()
    .eq('org_id', orgId)
    .eq('work_order_id', workOrderId)

  if (deleteError) throw deleteError
  if (!employeeIds.length) return

  const rows = employeeIds.map((employeeId) => ({
    org_id: orgId,
    work_order_id: workOrderId,
    employee_id: employeeId,
  }))

  const { error } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .insert(rows)

  if (error) throw error
}

async function loadAssigneesForWorkOrders(orgId, workOrderIds, { withPhotos = true } = {}) {
  if (!workOrderIds.length) return new Map()

  const data = await selectInChunks(workOrderIds, (chunk) => (
    supabaseAdmin
      .from('manual_work_order_assignees')
      .select(`
        work_order_id,
        employee_id,
        org_employees(
          id,
          name,
          emp_id,
          photo_url,
          location_id,
          department_id,
          org_locations!location_id(id, name),
          departments!department_id(id, name)
        )
      `)
      .eq('org_id', orgId)
      .in('work_order_id', chunk)
  ))

  const byWorkOrder = new Map()
  const photoPaths = []

  for (const row of data || []) {
    const employee = row.org_employees
    if (!employee) continue

    const mapped = {
      id: employee.id,
      name: employee.name,
      emp_id: employee.emp_id,
      photo_url: employee.photo_url || null,
      photo_signed_url: null,
      location_id: employee.location_id || null,
      department_id: employee.department_id || null,
      department_name: employee.departments?.name || null,
      location_name: employee.org_locations?.name || null,
      departments: employee.departments || null,
      org_locations: employee.org_locations || null,
    }

    if (mapped.photo_url) photoPaths.push(mapped.photo_url)
    if (!byWorkOrder.has(row.work_order_id)) byWorkOrder.set(row.work_order_id, [])
    byWorkOrder.get(row.work_order_id).push(mapped)
  }

  let signedByPath = new Map()
  if (withPhotos && photoPaths.length) {
    signedByPath = await getSignedUrls('org-assets', photoPaths)
  }

  for (const list of byWorkOrder.values()) {
    for (const employee of list) {
      if (employee.photo_url) {
        employee.photo_signed_url = signedByPath.get(employee.photo_url) || null
      }
    }
    list.sort((a, b) => a.name.localeCompare(b.name))
  }

  return byWorkOrder
}

function shortWorkOrderId(id) {
  return String(id || '').slice(0, 8).toUpperCase()
}

function resolveDisplayWoNumber(row) {
  return displayWorkOrderNumber(row) || shortWorkOrderId(row?.id)
}

/** Map legacy "created" filter to assigned; support "open" for active lifecycle. */
function normalizeStatusFilter(status) {
  if (!status || status === 'all') return null
  if (status === 'created') return 'assigned'
  return status
}

const WO_LIST_SELECT = [
  'id',
  'status',
  'wo_number',
  'source_type',
  'priority',
  'short_description',
  'problem_description',
  'created_at',
  'updated_at',
  'created_by',
  'assigned_department_id',
  'assigned_location_id',
  'work_request_id',
  'work_center',
  'scheduled_at',
  'asset_hierarchy',
  'permit_required',
  'permit_types',
  'permit_number',
  'equipment_id',
  'is_breakdown',
  'planned_start_at',
  'planned_end_at',
  'pm_plan_id',
  'progress_percent',
].join(', ')

const WO_TEXT_FILTERS = {
  wo_number: 'wo_number',
  summary: 'short_description',
  status: 'status',
  priority: 'priority',
  work_center: 'work_center',
  location: (query, value) => query.eq('assigned_location_id', value),
  pm_plan_id: (query, value) => query.eq('pm_plan_id', value),
  created_from: (query, value) => query.gte('created_at', value),
  created_to: (query, value) => query.lte('created_at', `${value}T23:59:59.999`),
}

const WO_SORT_COLUMNS = {
  wo_number: 'wo_number',
  summary: 'short_description',
  status: 'status',
  priority: 'priority',
  created_at: 'created_at',
  received_at: 'created_at',
  scheduled_at: 'scheduled_at',
}

function sortPreset(sortBy) {
  if (sortBy === 'oldest') return { sort: 'created_at', sortDir: 'asc' }
  if (sortBy === 'wo_number') return { sort: 'wo_number', sortDir: 'asc' }
  if (sortBy === 'summary') return { sort: 'summary', sortDir: 'asc' }
  return { sort: '', sortDir: 'desc' }
}

function applyWorkOrderListControls(query, controls = {}, fallback) {
  const preset = controls.sort ? { sort: controls.sort, sortDir: controls.sortDir } : sortPreset(controls.sortBy)
  let next = applyMappedFilters(query, controls.filters, WO_TEXT_FILTERS)
  next = applyStatusSelection(next, {
    statuses: controls.statuses,
    excludeStatuses: controls.excludeStatuses,
    defaultExclude: ['draft'],
  })
  return applyMappedSort(next, preset.sort, preset.sortDir, WO_SORT_COLUMNS, fallback)
}

const SOURCE_LABELS = {
  approved_work_request: 'Work request',
  preventive_maintenance: 'Preventive maintenance',
  manual: 'Manual',
  breakdown: 'Work request',
  user_self_request: 'User self request',
}

const WO_CSV_COLUMNS = [
  { label: 'WO #', value: (row) => row.wo_number || '' },
  { label: 'Short description', value: (row) => row.short_description || row.summary || '' },
  { label: 'Problem description', kind: 'long', value: (row) => row.problem_description || '' },
  { label: 'Status', value: (row) => row.status || '' },
  { label: 'Priority', value: (row) => row.priority || '' },
  { label: 'Progress %', value: (row) => row.progress_percent ?? '' },
  { label: 'Work request', value: (row) => row.work_request_number || '' },
  { label: 'Assigned to', value: (row) => (row.assignees || []).map((person) => person.name || person.display_name || person.email).filter(Boolean).join(', ') },
  { label: 'Created by', value: (row) => row.creator?.display_name || row.creator?.email || '' },
  { label: 'Created', value: (row) => row.created_at || '' },
  { label: 'Received', value: (row) => row.received_at || '' },
  { label: 'Scheduled', value: (row) => row.scheduled_at || '' },
  { label: 'Updated', value: (row) => row.updated_at || '' },
  { label: 'Work center', value: (row) => row.work_center || '' },
  { label: 'Location', value: (row) => row.assigned_location?.name || '' },
  { label: 'Department', value: (row) => row.assigned_department?.name || '' },
  { label: 'Source', value: (row) => SOURCE_LABELS[row.source_type] || row.source_type || '' },
  { label: 'Job nature', value: (row) => row.job_nature || '' },
  { label: 'Special instructions', kind: 'long', value: (row) => row.special_instructions || '' },
  { label: 'Job description', kind: 'long', value: (row) => row.job_description || '' },
  { label: 'Work permits', value: (row) => [row.permit_required ? 'Required' : '', row.permit_number, ...(Array.isArray(row.permit_types) ? row.permit_types : [])].filter(Boolean).join(', ') },
  { label: 'Planned start', value: (row) => row.planned_start_at || '' },
  { label: 'Planned end', value: (row) => row.planned_end_at || '' },
]

const SCHEDULED_WO_CSV_COLUMNS = WO_CSV_COLUMNS.map((col) => (
  col.label === 'WO #' ? { ...col, label: 'SCWO #' } : col
))

function applyWorkOrderStatusFilter(query, status) {
  const normalized = normalizeStatusFilter(status)
  if (!normalized) return query
  if (normalized === 'open') return query.in('status', WO_OPEN_LIST_STATUSES)
  if (normalized === 'inbox') return query.in('status', WO_ASSIGNED_LIST_STATUSES)
  return query.eq('status', normalized)
}

const ORDER_FROM_READ_ONLY_MESSAGE = 'Order From can view this work order. Only Order To or an assigned technician can change it.'

async function assertWorkOrderEditor(req, workOrderId) {
  const actors = await actorsForWorkOrder(req, workOrderId)
  if (isOrderFromOnlyViewer(actors)) {
    const err = new Error(ORDER_FROM_READ_ONLY_MESSAGE)
    err.status = 403
    throw err
  }

  const session = req.orgPermissions
  const canEdit = session?.is_org_admin
    || hasModulePermission(session, 'work_orders', 'update')
    || hasModulePermission(session, 'work_orders_received', 'update')
    || hasModulePermission(session, 'work_orders_approve', 'update')
  if (canEdit) return

  const employee = await getEmployeeByProfile(req.userProfile.org_id, req.userProfile.id, {
    email: req.userProfile.email,
  })
  if (!employee) {
    const err = new Error('You do not have permission to update this work order')
    err.status = 403
    throw err
  }
  const { data, error } = await supabaseAdmin
    .from('manual_work_order_assignees')
    .select('employee_id')
    .eq('org_id', req.userProfile.org_id)
    .eq('work_order_id', workOrderId)
    .eq('employee_id', employee.id)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    const err = new Error('You do not have permission to update this work order')
    err.status = 403
    throw err
  }
}

function isAssignableStatus(status) {
  return status === 'assigned' || status === 'returned_rework'
}

function assignmentDetailsFromBody(body) {
  const patch = {}
  if (!body || typeof body !== 'object') return patch
  if (body.work_center !== undefined) patch.work_center = body.work_center || null
  if (body.priority !== undefined) patch.priority = body.priority || null
  // job_nature is saved on the work request (see applyAssignmentNatureChange), not on the work order.
  if (body.planned_start_at !== undefined) patch.planned_start_at = body.planned_start_at || null
  if (body.planned_end_at !== undefined) patch.planned_end_at = body.planned_end_at || null
  if (body.special_instructions !== undefined) patch.special_instructions = body.special_instructions || null
  return patch
}

async function attachSummaries(_orgId, workOrders) {
  const wrIds = [...new Set((workOrders || []).map((row) => row.work_request_id).filter(Boolean))]
  let wrDescriptions = new Map()
  if (wrIds.length) {
    const data = await selectInChunks(wrIds, (chunk) => (
      supabaseAdmin
        .from('work_requests')
        .select('id, short_description, request_number, job_nature, is_breakdown')
        .in('id', chunk)
    ))
    wrDescriptions = new Map((data || []).map((row) => [row.id, row]))
  }

  return workOrders.map((row) => {
    const linked = wrDescriptions.get(row.work_request_id)
    const wrShort = String(linked?.short_description || '').trim()
    const woShort = String(row.short_description || '').trim()
    const shortDescription = wrShort || woShort || null
    return {
      ...row,
      wo_number: resolveDisplayWoNumber(row),
      short_description: shortDescription,
      summary: shortDescription || '',
      work_request_number: linked?.request_number || null,
      job_nature: linked?.job_nature || (linked?.is_breakdown || row.is_breakdown ? 'Breakdown' : null),
    }
  })
}

async function attachFieldValues(rows) {
  const ids = rows.map((row) => row.id).filter(Boolean)
  if (!ids.length) return rows
  let data = []
  try {
    data = await selectInChunks(ids, (chunk) => (
      supabaseAdmin
        .from('manual_work_order_values')
        .select('work_order_id, field_id, value_text')
        .in('work_order_id', chunk)
    ))
  } catch {
    return rows
  }
  const byWorkOrder = new Map()
  for (const value of data || []) {
    const text = String(value.value_text || '').trim()
    if (!text) continue
    if (!byWorkOrder.has(value.work_order_id)) byWorkOrder.set(value.work_order_id, {})
    byWorkOrder.get(value.work_order_id)[value.field_id] = text
  }
  return rows.map((row) => ({
    ...row,
    field_values: byWorkOrder.get(row.id) || {},
  }))
}

function personFromActor(actor, fallback = null) {
  if (!actor && !fallback) return null
  const name = actor?.name
    || fallback?.name
    || fallback?.full_name
    || fallback?.display_name
    || fallback?.email
    || null
  return {
    id: actor?.id || fallback?.id || null,
    email: actor?.email || fallback?.email || null,
    full_name: actor?.full_name || fallback?.full_name || name,
    display_name: name,
    name,
    photo_url: actor?.photo_url || fallback?.photo_url || null,
    avatar_url: actor?.avatar_url || fallback?.avatar_url || null,
    photo_signed_url: actor?.photo_signed_url || fallback?.photo_signed_url || null,
  }
}

async function buildWorkOrderListResponse(orgId, rows, existingAssigneesByWo = null, { withPhotos = true } = {}) {
  if (!rows.length) return []

  const withDepartments = await attachDepartmentAssignments(rows)
  const withSummaries = await attachSummaries(orgId, withDepartments)
  const assigneesByWo = existingAssigneesByWo
    || await loadAssigneesForWorkOrders(orgId, withSummaries.map((r) => r.id), { withPhotos })
  const unassignedSelf = withSummaries.filter((row) => (
    row.source_type === 'user_self_request' && !(assigneesByWo.get(row.id) || []).length
  ))
  if (unassignedSelf.length) {
    try {
      const healed = await ensureUserSelfCreatorAssigned(orgId, unassignedSelf, { skipAssigneeCheck: true })
      const healedIds = [...healed.statusById.keys()]
      if (healedIds.length) {
        const refreshed = await loadAssigneesForWorkOrders(orgId, healedIds)
        for (const [id, people] of refreshed) assigneesByWo.set(id, people)
        for (const row of withSummaries) {
          const status = healed.statusById.get(row.id)
          if (status) row.status = status
        }
      }
    } catch (err) {
      console.error('User self creator assignment failed:', err.message)
    }
  }
  const creatorIds = [...new Set(withSummaries.map((r) => r.created_by).filter(Boolean))]
  const creatorActors = creatorIds.length ? await loadTimelineActors(orgId, creatorIds) : new Map()
  const creatorById = new Map(
    [...creatorActors].map(([id, actor]) => [id, personFromActor(actor)]),
  )

  const withValues = await attachFieldValues(withSummaries)

  const [processSkips, woStatuses] = await Promise.all([
    loadOrgProcessSkips(orgId),
    listOrgStatuses(orgId, 'work_order', { includeInactive: true }),
  ])
  return withValues.map((row) => ({
    ...row,
    progress_percent: resolveProgressPercent(row, woStatuses),
    assignees: assigneesByWo.get(row.id) || [],
    creator: creatorById.get(row.created_by) || null,
    skip_technician_acceptance: Boolean(processSkips.get(workOrderFormIdForSource(row.source_type))),
  }))
}

async function promoteIfAcceptanceSkipped(orgId, workOrder, hasAssignees) {
  const status = await maybePromoteAssignedToAccepted(orgId, {
    formId: workOrderFormIdForSource(workOrder.source_type),
    workOrderId: workOrder.id,
    currentStatus: workOrder.status,
    hasAssignees: Boolean(hasAssignees),
  })
  return { ...workOrder, status }
}

async function countReceivedWorkOrdersByStatus(orgId, profile, employee, session, { search = null } = {}) {
  try {
    const args = {
      ...(await receivedVisibilityArgs(orgId, profile, employee, session)),
      p_search: search ? String(search).trim() || null : null,
    }
    const payload = await rpcJson('count_visible_received_work_orders_by_status', args)
    return parseStatusCountPayload(payload)
  } catch (err) {
    if (!isMissingRpcError(err)) throw err
  }
  return countStatusesViaRpc(
    'count_manual_work_orders_by_status',
    {
      p_org_id: orgId,
      p_location_id: employee?.location_id || null,
      p_profile_id: null,
      p_source_type: null,
      p_search: search ? String(search).trim() || null : null,
    },
    async () => [],
  )
}

async function countUnassignedWorkOrdersByStatus(orgId, profile, employee, session, { search = null } = {}) {
  try {
    const args = {
      ...(await receivedVisibilityArgs(orgId, profile, employee, session)),
      p_search: search ? String(search).trim() || null : null,
    }
    const payload = await rpcJson('count_unassigned_order_to_work_orders_by_status', args)
    return parseStatusCountPayload(payload)
  } catch (err) {
    if (!isMissingRpcError(err)) throw err
  }
  const allUnassigned = await listUnassignedOrderToWorkOrderIds(orgId, profile, employee, session, { status: 'all' })
  return tallyStatusesForWorkOrderIds(orgId, allUnassigned, { search })
}

async function countAssignedByMeWorkOrdersByStatus(orgId, employee, { search = null } = {}) {
  if (!employee?.id) return []
  try {
    const payload = await rpcJson('count_assigned_to_me_work_orders_by_status', {
      p_org_id: orgId,
      p_employee_id: employee.id,
      p_search: search ? String(search).trim() || null : null,
    })
    return parseStatusCountPayload(payload)
  } catch (err) {
    if (!isMissingRpcError(err)) throw err
  }
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select('status, manual_work_order_assignees!inner(employee_id)')
    .eq('org_id', orgId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
    .neq('status', 'draft')
  query = excludeScheduledWorkOrders(query)
  query = applyIlikeSearch(query, search, ['wo_number', 'short_description', 'problem_description'])
  const { data, error } = await query
  if (error) throw error
  const map = new Map()
  for (const row of data || []) {
    const key = String(row.status || '')
    if (!key) continue
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()].map(([status, count]) => ({ status, count }))
}

async function countManualCreatedAssignedWorkOrdersByStatus(orgId, profileId, employee, { search = null } = {}) {
  if (!profileId || !employee?.id) return []
  try {
    const payload = await rpcJson('count_manual_created_assigned_work_orders_by_status', {
      p_org_id: orgId,
      p_profile_id: profileId,
      p_employee_id: employee.id,
      p_search: search ? String(search).trim() || null : null,
    })
    return parseStatusCountPayload(payload)
  } catch (err) {
    if (!isMissingRpcError(err)) throw err
  }
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select('status, manual_work_order_assignees!inner(employee_id)')
    .eq('org_id', orgId)
    .eq('created_by', profileId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
    .neq('status', 'draft')
  query = onlyManualOriginWorkOrders(query)
  query = applyIlikeSearch(query, search, ['wo_number', 'short_description', 'problem_description'])
  const { data, error } = await query
  if (error) throw error
  const map = new Map()
  for (const row of data || []) {
    const key = String(row.status || '')
    if (!key) continue
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()].map(([status, count]) => ({ status, count }))
}

async function listReceivedWorkOrders(orgId, profile, {
  status = 'all',
  limit = 50,
  offset = 0,
  search = null,
  session = null,
  controls = null,
} = {}) {
  const employee = await getEmployeeByProfile(orgId, profile?.id, { email: profile?.email })
  if (!hasOrderToTabAccess(employee, session)) {
    return listEnvelope([], { total: 0, limit, offset, status_counts: [] })
  }

  const [{ ids, total }, status_counts] = await Promise.all([
    pageVisibleReceivedWorkOrderIds(
      orgId,
      profile,
      employee,
      session,
      { status, limit, offset, search, controls },
    ),
    countReceivedWorkOrdersByStatus(orgId, profile, employee, session, { search }),
  ])
  if (!ids.length) return listEnvelope([], { total, limit, offset, status_counts })

  const data = await selectInChunks(ids, (chunk) => (
    supabaseAdmin
      .from('manual_work_orders')
      .select(WO_LIST_SELECT)
      .eq('org_id', orgId)
      .in('id', chunk)
  ))

  const rows = await buildWorkOrderListResponse(orgId, data || [])
  const byId = new Map(rows.map((row) => [row.id, row]))
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean)
  return listEnvelope(ordered, { total, limit, offset, status_counts })
}

async function tallyStatusesForWorkOrderIds(orgId, ids, { search = null } = {}) {
  if (!ids.length) return []
  const data = await selectInChunks(ids, (chunk) => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select('status')
      .eq('org_id', orgId)
      .in('id', chunk)
      .neq('status', 'draft')
    query = excludeScheduledWorkOrders(query)
    query = applyIlikeSearch(query, search, ['wo_number', 'short_description', 'problem_description'])
    return query
  })
  const map = new Map()
  for (const row of data || []) {
    const key = String(row.status || '')
    if (!key) continue
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()].map(([status, count]) => ({ status, count }))
}

function stripJoinedAssignees(rows) {
  return (rows || []).map(({ manual_work_order_assignees: _joined, ...rest }) => rest)
}

/** Assigned to Me badge — WOs where I am an assignee (bounded SQL join, no .in() URL list). */
async function countAssignedByMe(orgId, profile, { status = 'all' } = {}) {
  const employee = await getEmployeeByProfile(orgId, profile?.id || profile, { email: profile?.email })
  if (!employee) return 0
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select('id, manual_work_order_assignees!inner(employee_id)', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
  query = excludeScheduledWorkOrders(query)
  query = applyWorkOrderStatusFilter(query, status)
  query = query.neq('status', 'draft')
  const { count, error } = await query
  if (error) throw error
  return count || 0
}

async function listAssignedByMeWorkOrders(orgId, profile, {
  status = 'all',
  limit = 50,
  offset = 0,
  search = null,
  controls = null,
} = {}) {
  const employee = await getEmployeeByProfile(orgId, profile?.id || profile, { email: profile?.email })
  if (!employee) return listEnvelope([], { total: 0, limit, offset, status_counts: [] })

  const searchColumns = ['wo_number', 'short_description', 'problem_description']
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select(`${WO_LIST_SELECT}, manual_work_order_assignees!inner(employee_id)`, { count: 'exact' })
    .eq('org_id', orgId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
  query = excludeScheduledWorkOrders(query)
  query = applyIlikeSearch(query, search, searchColumns)
  query = applyWorkOrderStatusFilter(query, status)
  query = applyWorkOrderListControls(query, controls, (sorted) => sorted.order('created_at', { ascending: false }))
  query = query.range(offset, offset + limit - 1)

  const [{ data: workOrders, error, count }, status_counts] = await Promise.all([
    query,
    countAssignedByMeWorkOrdersByStatus(orgId, employee, { search }),
  ])
  if (error) throw error
  const rows = await buildWorkOrderListResponse(orgId, stripJoinedAssignees(workOrders))
  return listEnvelope(rows, { total: count || 0, limit, offset, status_counts })
}

async function listUnassignedWorkOrders(orgId, profile, {
  status = 'all',
  limit = 50,
  offset = 0,
  search = null,
  session = null,
  controls = null,
} = {}) {
  const employee = await getEmployeeByProfile(orgId, profile?.id, { email: profile?.email })
  if (!hasOrderToTabAccess(employee, session)) {
    return listEnvelope([], { total: 0, limit, offset, status_counts: [] })
  }

  const [{ ids, total }, status_counts] = await Promise.all([
    pageUnassignedOrderToWorkOrderIds(
      orgId,
      profile,
      employee,
      session,
      { status, limit, offset, search, controls },
    ),
    countUnassignedWorkOrdersByStatus(orgId, profile, employee, session, { search }),
  ])
  if (!ids.length) return listEnvelope([], { total, limit, offset, status_counts })

  const data = await selectInChunks(ids, (chunk) => (
    supabaseAdmin
      .from('manual_work_orders')
      .select(WO_LIST_SELECT)
      .eq('org_id', orgId)
      .in('id', chunk)
  ))
  const rows = await buildWorkOrderListResponse(orgId, data || [])
  const byId = new Map(rows.map((row) => [row.id, row]))
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean)
  return listEnvelope(ordered, { total, limit, offset, status_counts })
}

async function listManualCreatedAssignedWorkOrders(orgId, profile, {
  status = 'all',
  limit = 50,
  offset = 0,
  search = null,
  controls = null,
} = {}) {
  const profileId = profile?.id || profile
  const employee = await getEmployeeByProfile(orgId, profileId, { email: profile?.email })
  if (!employee) return listEnvelope([], { total: 0, limit, offset, status_counts: [] })

  const searchColumns = ['wo_number', 'short_description', 'problem_description']
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select(`${WO_LIST_SELECT}, manual_work_order_assignees!inner(employee_id)`, { count: 'exact' })
    .eq('org_id', orgId)
    .eq('created_by', profileId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
  query = onlyManualOriginWorkOrders(query)
  query = applyIlikeSearch(query, search, searchColumns)
  query = applyWorkOrderStatusFilter(query, status)
  query = applyWorkOrderListControls(query, controls, (sorted) => sorted.order('created_at', { ascending: false }))
  query = query.range(offset, offset + limit - 1)

  const [{ data, error, count }, status_counts] = await Promise.all([
    query,
    countManualCreatedAssignedWorkOrdersByStatus(orgId, profileId, employee, { search }),
  ])
  if (error) throw error
  const rows = await buildWorkOrderListResponse(orgId, stripJoinedAssignees(data))
  return listEnvelope(rows, { total: count || 0, limit, offset, status_counts })
}

async function countManualCreatedAssigned(orgId, profile) {
  const profileId = profile?.id || profile
  const employee = await getEmployeeByProfile(orgId, profileId, { email: profile?.email })
  if (!employee) return 0
  let query = supabaseAdmin
    .from('manual_work_orders')
    .select('id, manual_work_order_assignees!inner(employee_id)', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('created_by', profileId)
    .eq('manual_work_order_assignees.org_id', orgId)
    .eq('manual_work_order_assignees.employee_id', employee.id)
    .neq('status', 'draft')
  query = onlyManualOriginWorkOrders(query)
  const { count, error } = await query
  if (error) throw error
  return count || 0
}

async function enrichWorkOrderRow(orgId, row, assigneesByWo = null) {
  const [withDept] = await attachDepartmentAssignments([row])
  const [withSummary] = await attachSummaries(orgId, [withDept])
  const assignees = assigneesByWo?.get(row.id)
    ?? (await loadAssigneesForWorkOrders(orgId, [row.id])).get(row.id)
    ?? []

  const creatorActors = row.created_by
    ? await loadTimelineActors(orgId, [row.created_by])
    : new Map()

  return {
    ...withSummary,
    assignees,
    creator: personFromActor(row.created_by ? creatorActors.get(row.created_by) : null),
  }
}

async function loadWorkOrderDetail(orgId, workOrderId, { employee = null, profile = null, session = null } = {}) {
  const { data: workOrder, error } = await supabaseAdmin
    .from('manual_work_orders')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workOrderId)
    .maybeSingle()

  if (error) throw error
  if (!workOrder) return null
  if (employee) {
    const allowed = await employeeCanViewReceivedWorkOrder(
      orgId,
      employee,
      workOrder,
      profile,
      session,
    )
    if (!allowed) return null
  }

  const { data: values, error: valuesError } = await supabaseAdmin
    .from('manual_work_order_values')
    .select('*')
    .eq('org_id', orgId)
    .eq('work_order_id', workOrderId)

  if (valuesError) throw valuesError

  if (workOrder.source_type === 'user_self_request') {
    try {
      const healed = await ensureUserSelfCreatorAssigned(orgId, [workOrder])
      const status = healed.statusById.get(workOrder.id)
      if (status) workOrder.status = status
    } catch (err) {
      console.error('User self creator assignment failed:', err.message)
    }
  }

  const timeline = await loadWorkOrderTimeline(orgId, workOrderId)

  const [fields, settingsMap] = await Promise.all([
    loadOrgWorkOrderFields(orgId),
    loadFieldSettings(orgId),
  ])
  const schema = buildFormSchema(fields, settingsMap)
  const fieldById = new Map(fields.map((f) => [f.id, f]))
  const valueByFieldId = new Map((values || []).map((val) => [val.field_id, val]))
  const seenFieldIds = new Set()

  const sections = []
  for (const section of schema.sections || []) {
    const sectionFields = []
    for (const field of section.fields || []) {
      seenFieldIds.add(field.id)
      const val = valueByFieldId.get(field.id)
      sectionFields.push({
        id: field.id,
        name: field.name,
        field_type: field.field_type,
        value_text: val?.value_text ?? null,
        value_json: val?.value_json ?? null,
      })
    }
    if (sectionFields.length) {
      sections.push({ id: section.id, name: section.name, fields: sectionFields })
    }
  }

  // Keep values for fields later removed from the form schema
  const orphanBySection = new Map()
  for (const val of values || []) {
    if (seenFieldIds.has(val.field_id)) continue
    const field = fieldById.get(val.field_id)
    if (!field || field.kind !== 'parent') continue
    const sectionId = field.section_id || '_other'
    if (!orphanBySection.has(sectionId)) {
      const sectionMeta = fieldById.get(sectionId)
      orphanBySection.set(sectionId, {
        id: sectionId,
        name: sectionMeta?.name || 'Other fields',
        fields: [],
      })
    }
    orphanBySection.get(sectionId).fields.push({
      id: field.id,
      name: field.name,
      field_type: field.field_type,
      value_text: val.value_text,
      value_json: val.value_json,
    })
  }
  for (const section of orphanBySection.values()) {
    if (section.fields.length) sections.push(section)
  }

  const enriched = await enrichWorkOrderRow(orgId, workOrder)

  let jobNature = workOrder.job_nature || null
  let workRequestNumber = null
  let workRequestSnapshot = null
  if (workOrder.work_request_id) {
    const { data: wr, error: wrError } = await supabaseAdmin
      .from('work_requests')
      .select(`
        id, request_number, request_type, request_date, job_nature, is_breakdown,
        short_description, problem_description, remarks, priority, attachments, asset_hierarchy,
        requested_by, order_from_department_id, order_to_department_id,
        order_from:departments!work_requests_order_from_department_id_fkey(id, name),
        order_to:departments!work_requests_order_to_department_id_fkey(id, name),
        requester:profiles!work_requests_requested_by_fkey(id, full_name, email),
        equipment(
          id, name, code, qr_code, location_id, department_id, area_id,
          areas(id, name, code)
        )
      `)
      .eq('org_id', orgId)
      .eq('id', workOrder.work_request_id)
      .maybeSingle()
    const linked = wrError ? null : wr
    if (!linked && wrError) {
      const { data: fallback } = await supabaseAdmin
        .from('work_requests')
        .select('request_number, job_nature, is_breakdown, short_description')
        .eq('org_id', orgId)
        .eq('id', workOrder.work_request_id)
        .maybeSingle()
      workRequestNumber = fallback?.request_number || null
      if (!jobNature) {
        jobNature = fallback?.job_nature || (fallback?.is_breakdown ? 'Breakdown' : null)
      }
      const wrShort = String(fallback?.short_description || '').trim()
      if (wrShort) {
        enriched.short_description = wrShort
        enriched.summary = wrShort
      }
    } else if (linked) {
      workRequestNumber = linked.request_number || null
      if (!jobNature) {
        jobNature = linked.job_nature || (linked.is_breakdown ? 'Breakdown' : null)
      }
      const wrShort = String(linked.short_description || '').trim()
      if (wrShort) {
        enriched.short_description = wrShort
        enriched.summary = wrShort
      }
      const equipment = linked.equipment || null
      workRequestSnapshot = {
        id: linked.id,
        request_number: linked.request_number || null,
        request_type: linked.request_type || null,
        request_date: linked.request_date || null,
        job_nature: linked.job_nature || null,
        job_nature_label: linked.job_nature || null,
        is_breakdown: Boolean(linked.is_breakdown),
        short_description: linked.short_description || null,
        problem_description: linked.problem_description || null,
        remarks: linked.remarks || null,
        priority: linked.priority || null,
        requested_by: linked.requested_by || null,
        requester: personFromActor(
          linked.requested_by
            ? (await loadTimelineActors(orgId, [linked.requested_by])).get(linked.requested_by)
            : null,
          linked.requester,
        ),
        order_from_department_id: linked.order_from_department_id || null,
        order_to_department_id: linked.order_to_department_id || null,
        order_from: linked.order_from || null,
        order_to: linked.order_to || null,
        asset_hierarchy: Array.isArray(linked.asset_hierarchy) ? linked.asset_hierarchy : [],
        attachments: Array.isArray(linked.attachments) ? linked.attachments : [],
        equipment: equipment ? {
          id: equipment.id,
          name: equipment.name || null,
          code: equipment.code || null,
          qr_code: equipment.qr_code || null,
          location_id: equipment.location_id || null,
          department_id: equipment.department_id || null,
          area_id: equipment.area_id || null,
          area_name: equipment.areas?.name || null,
        } : null,
      }
    }
  }
  if (!jobNature && workOrder.is_breakdown) jobNature = 'Breakdown'

  // Legacy WOs used source_type "breakdown" for job nature Breakdown — treat as work request.
  const displaySourceType = workOrder.source_type === 'breakdown'
    ? 'approved_work_request'
    : workOrder.source_type

  let dailyLogsPayload = { logs: [], open_log: null, material_summary: [] }
  try {
    dailyLogsPayload = await listWorkOrderDailyLogs(orgId, workOrderId)
  } catch {
    // Table may not exist until patch 71 is applied — keep detail usable.
  }

  let assetHierarchy = Array.isArray(workOrder.asset_hierarchy) ? workOrder.asset_hierarchy : []
  if (workOrder.equipment_id) {
    try {
      const live = await buildAssetHierarchy(orgId, workOrder.equipment_id)
      if (live.length) assetHierarchy = live
    } catch {
      // Keep the hierarchy saved on the work order.
    }
  }

  if (workRequestSnapshot && !workRequestSnapshot.asset_hierarchy.length && assetHierarchy.length) {
    workRequestSnapshot = { ...workRequestSnapshot, asset_hierarchy: assetHierarchy }
  }

  const skipTechnicianAcceptance = Boolean(
    (await loadOrgProcessSkips(orgId)).get(workOrderFormIdForSource(workOrder.source_type)),
  )

  return {
    ...enriched,
    asset_hierarchy: assetHierarchy,
    source_type: displaySourceType,
    source_type_raw: workOrder.source_type,
    job_nature: jobNature,
    job_nature_options: workOrder.work_request_id ? await resolveJobNatureChoiceList(orgId) : [],
    work_request_id: workOrder.work_request_id || null,
    work_request_number: workRequestNumber,
    work_request: workRequestSnapshot,
    wo_number: resolveDisplayWoNumber(workOrder),
    sections,
    timeline,
    permit_type_options: await allowedPermitTypeValues(orgId, workOrder.source_type),
    skip_technician_acceptance: skipTechnicianAcceptance,
    allowed_next_statuses: await getAllowedNextWorkOrderStatuses(orgId, workOrder.status, {
      skipTechnicianAcceptance,
    }),
    daily_logs: dailyLogsPayload.logs,
    daily_log_open: dailyLogsPayload.open_log,
    material_summary: dailyLogsPayload.material_summary,
    daily_log_can_edit: DAILY_LOG_ACTIVE_STATUSES.has(workOrder.status),
    daily_log_visible: (
      DAILY_LOG_ACTIVE_STATUSES.has(workOrder.status)
      || DAILY_LOG_READONLY_STATUSES.has(workOrder.status)
      || (dailyLogsPayload.logs || []).length > 0
    ),
  }
}

function normalizeFileMeta(item) {
  if (!item || typeof item !== 'object' || !item.path) return null
  return {
    path: item.path,
    name: item.name || null,
    mime_type: item.mime_type || item.type || null,
    size: item.size ?? null,
    bucket: item.bucket || 'work-order-assets',
  }
}

function normalizeValue(fieldType, raw) {
  if (raw === null || raw === undefined || raw === '') return { value_text: null, value_json: null }

  if (fieldType === 'checkbox' && Array.isArray(raw)) {
    const values = raw.map((item) => String(item ?? '').trim()).filter(Boolean)
    if (!values.length) return { value_text: null, value_json: null }
    return { value_text: values.join(', '), value_json: { values } }
  }

  if (fieldType === 'checkbox') {
    const checked = Boolean(raw)
    return { value_text: checked ? 'true' : 'false', value_json: { checked } }
  }

  if (fieldType === 'number') {
    const num = Number(raw)
    if (Number.isNaN(num)) throw new Error('Invalid number value')
    return { value_text: String(num), value_json: { number: num } }
  }

  if (fieldType === 'file' || fieldType === 'image') {
    if (typeof raw !== 'object' || raw === null) return { value_text: null, value_json: null }

    const list = Array.isArray(raw.files)
      ? raw.files.map(normalizeFileMeta).filter(Boolean)
      : raw.path
        ? [normalizeFileMeta(raw)].filter(Boolean)
        : []

    if (!list.length) return { value_text: null, value_json: null }

    return {
      value_text: list.map((f) => f.name || f.path).join(', '),
      value_json: { files: list },
    }
  }

  if (Array.isArray(raw)) {
    const joined = raw.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ')
    if (!joined) return { value_text: null, value_json: null }
    return { value_text: joined, value_json: { values: raw } }
  }

  if (typeof raw === 'object') {
    return { value_text: null, value_json: null }
  }

  return { value_text: String(raw), value_json: null }
}

router.get('/manual/form', canReadWorkOrders, async (req, res) => {
  try {
    const orgId = req.userProfile.org_id
    const [fields, settingsMap] = await Promise.all([
      loadOrgWorkOrderFields(orgId),
      loadFieldSettings(orgId),
    ])
    res.json(await attachSectionIconUrls(buildFormSchema(fields, settingsMap)))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/manual/form-settings', canReadWorkOrders, async (req, res) => {
  try {
    const orgId = req.userProfile.org_id
    const [fields, settingsMap] = await Promise.all([
      loadOrgWorkOrderFields(orgId),
      loadFieldSettings(orgId),
    ])
    res.json({ sections: buildSettingsList(fields, settingsMap) })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/manual/template', canCreateWorkOrders, async (req, res) => {
  try {
    const buffer = await buildWorkOrdersTemplate(req.userProfile.org_id)
    res.json(excelFilePayload('work-orders-template.xlsx', buffer))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/manual/import', canCreateWorkOrders, async (req, res) => {
  try {
    const buffer = bufferFromBase64Upload(req.body?.data)
    const outcome = await enqueueOrRunBulkImport({
      orgId: req.userProfile.org_id,
      userId: req.userProfile.id,
      templateKey: 'work_orders',
      fileName: 'work-orders.xlsx',
      buffer,
      context: { profileId: req.userProfile.id },
      forceSync: wantsSyncImport(req),
    })
    sendBulkImportResponse(res, outcome)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.put('/manual/form-settings', canManageFormSettings, async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    const updates = Array.isArray(req.body?.settings) ? req.body.settings : []
    const sectionIds = Array.isArray(req.body?.section_ids) ? req.body.section_ids : null
    if (!updates.length && !sectionIds?.length) {
      return res.status(400).json({ error: 'No settings provided' })
    }

    if (sectionIds?.length) {
      await reorderWorkOrderSections(orgId, sectionIds)
    }

    let fields = await loadOrgWorkOrderFields(orgId)

    if (updates.length) {
      const validIds = new Set(
        fields
          .filter((f) => (f.kind === 'section' || f.kind === 'parent') && f.is_active !== false)
          .map((f) => f.id)
      )

      const now = new Date().toISOString()
      const rows = []
      for (const item of updates) {
        if (!item?.field_id || !validIds.has(item.field_id)) {
          return res.status(400).json({ error: 'Invalid field in settings' })
        }
        rows.push({
          org_id: orgId,
          field_id: item.field_id,
          is_visible: Boolean(item.is_visible),
          updated_at: now,
        })
      }

      const { error } = await supabaseAdmin
        .from('work_order_field_settings')
        .upsert(rows, { onConflict: 'org_id,field_id' })

      if (error) return res.status(500).json({ error: error.message })
      fields = await loadOrgWorkOrderFields(orgId)
    }

    const settingsMap = await loadFieldSettings(orgId)
    res.json({ sections: buildSettingsList(fields, settingsMap) })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

function optionalTimestamp(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function sanitizeWorkOrderAttachments(value) {
  if (!Array.isArray(value)) return []
  return value.slice(0, 20).map((item) => ({
    path: String(item?.path || '').slice(0, 500),
    name: String(item?.name || '').slice(0, 200),
    mime_type: String(item?.mime_type || item?.type || '').slice(0, 120),
    size: Number(item?.size) || 0,
    bucket: String(item?.bucket || '').slice(0, 80),
  })).filter((item) => item.path)
}

function clipOptional(fieldLimits, key, value) {
  if (value == null || value === '') return null
  return clipTrimmedToLimit(fieldLimits, key, value)
}

function optionalNumber(value) {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function nativeManualWorkOrderFields(body, fieldLimits) {
  const problemDescription = clipTrimmedToLimit(fieldLimits, 'problem_description', body?.problem_description)
  const shortDescription = clipTrimmedToLimit(fieldLimits, 'short_description', plainTextFromRich(body?.short_description))
    || clipTrimmedToLimit(fieldLimits, 'short_description', plainTextFromRich(problemDescription), { soft: true })
  const rawPriority = String(body?.priority || '').trim().toLowerCase()
  const permitTypes = Array.isArray(body?.permit_types)
    ? body.permit_types.map((item) => String(item || '').trim()).filter(Boolean)
    : []
  return {
    problem_description: problemDescription,
    short_description: shortDescription,
    priority: ['high', 'medium', 'low'].includes(rawPriority) ? rawPriority : 'medium',
    work_center: body?.work_center != null && String(body.work_center).trim()
      ? String(body.work_center).trim()
      : null,
    special_instructions: body?.special_instructions != null && String(body.special_instructions).trim()
      ? String(body.special_instructions).trim()
      : null,
    planned_start_at: optionalTimestamp(body?.planned_start_at),
    planned_end_at: optionalTimestamp(body?.planned_end_at),
    is_breakdown: Boolean(body?.is_breakdown),
    equipment_id: body?.equipment_id || null,
    attachments: sanitizeWorkOrderAttachments(body?.attachments),
    form_field_values: body?.form_field_values && typeof body.form_field_values === 'object'
      ? body.form_field_values
      : {},
    vendor_id: body?.vendor_id || null,
    vendor_expense: optionalNumber(body?.vendor_expense),
    labour_count: optionalNumber(body?.labour_count),
    work_start_at: optionalTimestamp(body?.work_start_at),
    work_end_at: optionalTimestamp(body?.work_end_at),
    job_description: clipOptional(fieldLimits, 'job_description', body?.job_description),
    root_cause: clipOptional(fieldLimits, 'root_cause', body?.root_cause),
    action_taken: clipOptional(fieldLimits, 'action_taken', body?.action_taken),
    special_tools_used: clipOptional(fieldLimits, 'special_tools_used', body?.special_tools_used),
    safety_precautions: clipOptional(fieldLimits, 'safety_precautions', body?.safety_precautions),
    lessons_learned: clipOptional(fieldLimits, 'lessons_learned', body?.lessons_learned),
    execution_remarks: clipOptional(fieldLimits, 'execution_remarks', body?.execution_remarks),
    material_consumed: body?.material_consumed != null && String(body.material_consumed).trim()
      ? String(body.material_consumed)
      : null,
    permit_required: Boolean(body?.permit_required),
    permit_types: permitTypes,
    permit_number: body?.permit_number != null && String(body.permit_number).trim()
      ? String(body.permit_number).trim()
      : null,
    permit_issue_at: optionalTimestamp(body?.permit_issue_at),
    permit_expiry_at: optionalTimestamp(body?.permit_expiry_at),
  }
}

/** In-memory create idempotency (same browser/tab double-submit within a few minutes). */
const MANUAL_CREATE_IDEMPOTENCY = new Map()
const MANUAL_CREATE_INFLIGHT = new Map()
const MANUAL_CREATE_IDEMPOTENCY_TTL_MS = 5 * 60 * 1000

function manualCreateIdempotencyKey(orgId, userId, clientRequestId) {
  const token = String(clientRequestId || '').trim()
  if (!token || token.length > 120) return null
  return `${orgId}:${userId}:${token}`
}

function rememberManualCreate(key, workOrder) {
  if (!key || !workOrder?.id) return
  MANUAL_CREATE_IDEMPOTENCY.set(key, {
    workOrder,
    expires: Date.now() + MANUAL_CREATE_IDEMPOTENCY_TTL_MS,
  })
}

function takeManualCreate(key) {
  if (!key) return null
  const hit = MANUAL_CREATE_IDEMPOTENCY.get(key)
  if (!hit) return null
  if (hit.expires <= Date.now()) {
    MANUAL_CREATE_IDEMPOTENCY.delete(key)
    return null
  }
  return hit.workOrder
}

router.post('/manual', canCreateWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const userId = req.userProfile.id
  const idempotencyKey = manualCreateIdempotencyKey(
    orgId,
    userId,
    req.body?.client_request_id || req.get('idempotency-key'),
  )
  let resolveInflight = null
  let rejectInflight = null
  try {
    if (idempotencyKey) {
      const replay = takeManualCreate(idempotencyKey)
      if (replay) return res.status(200).json(replay)
      const pending = MANUAL_CREATE_INFLIGHT.get(idempotencyKey)
      if (pending) {
        const workOrder = await pending
        return res.status(200).json(workOrder)
      }
      const gate = new Promise((resolve, reject) => {
        resolveInflight = resolve
        rejectInflight = reject
      })
      MANUAL_CREATE_INFLIGHT.set(idempotencyKey, gate)
    }

    const requested = String(req.body?.status || 'draft')
    const status = requested === 'completed'
      ? 'completed'
      : (requested === 'created' || requested === 'assigned' ? 'assigned' : 'draft')
    const values = req.body?.values && typeof req.body.values === 'object' ? req.body.values : {}

    // Duplicate → prefilled create: block saves that are unchanged copies of the source.
    await enforceWorkRecordClone({
      body: req.body,
      loadSource: async (sourceId) => {
        const { data: source, error: sourceError } = await supabaseAdmin
          .from('manual_work_orders')
          .select('*')
          .eq('org_id', orgId)
          .eq('id', sourceId)
          .maybeSingle()
        if (sourceError) throw sourceError
        if (!source) return null
        const sourceAssignees = (await loadAssigneesForWorkOrders(orgId, [sourceId], { withPhotos: false })).get(sourceId) || []
        return { ...source, assigned_employee_ids: sourceAssignees.map((row) => row.id) }
      },
      toComparable: toManualWorkOrderCloneComparable,
      uniqueKeys: MANUAL_WO_CLONE_UNIQUE_KEYS,
      compareKeys: MANUAL_WO_CLONE_COMPARE_KEYS,
    })

    const [fields, settingsMap] = await Promise.all([
      loadOrgWorkOrderFields(orgId),
      loadFieldSettings(orgId),
    ])
    const schema = buildFormSchema(fields, settingsMap)
    const allowedFields = buildAllowedFieldsMap(schema)
    const creator = await getEmployeeByProfile(orgId, userId, { email: req.userProfile.email })
    const canChooseOrderTo = Boolean(req.orgPermissions?.is_org_admin)
      || isOrgAdminAccessRoleName(req.orgPermissions?.access_role?.name)
    const requestedOrderTo = canChooseOrderTo
      ? (req.body?.assigned_department_id || creator?.department_id || null)
      : (creator?.department_id || null)
    if (!canChooseOrderTo && !requestedOrderTo) {
      return res.status(400).json({ error: 'Your account is not linked to a department.' })
    }
    let departmentAssignment = await validateAssignedDepartment(
      orgId,
      requestedOrderTo,
      req.body?.assigned_location_id || creator?.location_id || null,
      { fallbackLocationId: creator?.location_id || null },
    )

    const departmentId = departmentAssignment?.assigned_department_id || null
    if ((status === 'assigned' || status === 'completed') && !departmentId) {
      return res.status(400).json({ error: 'Select an Order to department.' })
    }
    if (status === 'assigned' || status === 'completed') {
      await assertChecklistSelected(orgId, 'work_orders.manual', req.body?.checklist_template_id)
    }
    let woNumber = null
    if ((status === 'assigned' || status === 'completed') && departmentId) {
      woNumber = await generateWorkOrderNumber(orgId, departmentId)
    }

    const fieldLimits = await getTextFieldLimitsMap(orgId)
    const nativeFields = nativeManualWorkOrderFields(req.body, fieldLimits)
    const assignedEmployeeIds = Array.isArray(req.body?.assigned_employee_ids)
      ? await validateAssignedEmployees(orgId, req.body.assigned_employee_ids, {
        locationId: departmentAssignment?.assigned_location_id || null,
        departmentId,
      })
      : []

    let checklistTemplateId = null
    let checklistSnapshot = {}
    if (req.body?.checklist_template_id) {
      const template = await assertChecklistForForm(orgId, req.body.checklist_template_id, 'work_orders.manual')
      checklistTemplateId = template.id
      checklistSnapshot = await snapshotChecklistTemplate(orgId, template.id) || {}
    }

    const { data: workOrder, error: woError } = await supabaseAdmin
      .from('manual_work_orders')
      .insert({
        org_id: orgId,
        status,
        wo_number: woNumber,
        source_type: 'manual',
        // Completed / terminal manual WOs always start at 100% progress.
        progress_percent: isCompletedProgressStatus(status) ? 100 : (status === 'draft' ? 0 : null),
        created_by: userId,
        supervisor_id: userId,
        assigned_department_id: departmentAssignment?.assigned_department_id || null,
        assigned_location_id: departmentAssignment?.assigned_location_id || null,
        priority: nativeFields.priority,
        problem_description: nativeFields.problem_description,
        short_description: nativeFields.short_description,
        work_center: nativeFields.work_center,
        equipment_id: nativeFields.equipment_id,
        special_instructions: nativeFields.special_instructions,
        planned_start_at: nativeFields.planned_start_at,
        planned_end_at: nativeFields.planned_end_at,
        is_breakdown: nativeFields.is_breakdown,
        attachments: nativeFields.attachments,
        form_field_values: nativeFields.form_field_values,
        vendor_id: nativeFields.vendor_id,
        vendor_expense: nativeFields.vendor_expense,
        labour_count: nativeFields.labour_count,
        work_start_at: nativeFields.work_start_at,
        work_end_at: nativeFields.work_end_at,
        job_description: nativeFields.job_description,
        root_cause: nativeFields.root_cause,
        action_taken: nativeFields.action_taken,
        special_tools_used: nativeFields.special_tools_used,
        safety_precautions: nativeFields.safety_precautions,
        lessons_learned: nativeFields.lessons_learned,
        execution_remarks: nativeFields.execution_remarks,
        material_consumed: nativeFields.material_consumed,
        permit_required: nativeFields.permit_required,
        permit_types: nativeFields.permit_types,
        permit_number: nativeFields.permit_number,
        permit_issue_at: nativeFields.permit_issue_at,
        permit_expiry_at: nativeFields.permit_expiry_at,
        checklist_template_id: checklistTemplateId,
        checklist_snapshot: checklistSnapshot,
        checklist_values: {},
      })
      .select('*')
      .single()

    if (woError) return res.status(500).json({ error: woError.message })

    await syncWorkOrderAssignees(orgId, workOrder.id, assignedEmployeeIds)
    const promoted = status === 'completed'
      ? workOrder
      : (assignedEmployeeIds.length
        ? await promoteIfAcceptanceSkipped(orgId, workOrder, assignedEmployeeIds.length)
        : workOrder)

    const valueCount = await upsertWorkOrderValues(orgId, workOrder.id, values, allowedFields)

    if (status === 'assigned' || status === 'completed') {
      await addWorkOrderTimelineEvent(
        orgId,
        workOrder.id,
        'work_order_generated',
        woNumber
          ? `Manual work order ${woNumber} ${status === 'completed' ? 'recorded' : 'created'}.`
          : `Manual work order ${status === 'completed' ? 'recorded' : 'created'}.`,
        userId,
        { newStatus: status },
      )
      await addWorkOrderAuditEntry(
        orgId,
        workOrder.id,
        userId,
        'manual_created',
        { newStatus: status, departmentId },
      )
    }

    const enriched = await enrichWorkOrderRow(orgId, promoted)
    const payload = { ...enriched, wo_number: resolveDisplayWoNumber(promoted), value_count: valueCount }
    rememberManualCreate(idempotencyKey, payload)
    resolveInflight?.(payload)

    res.status(201).json(payload)
  } catch (err) {
    rejectInflight?.(err)
    res.status(err.status || 400).json({ error: err.message })
  } finally {
    if (idempotencyKey) MANUAL_CREATE_INFLIGHT.delete(idempotencyKey)
  }
})

router.patch('/manual/:id/assignment', canApproveWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  const workOrderId = req.params.id
  const claimSelf = Boolean(req.body?.claim_self)

  try {
    const assignmentActors = await actorsForWorkOrder(req, workOrderId)
    if (isOrderFromOnlyViewer(assignmentActors)) {
      return res.status(403).json({ error: ORDER_FROM_READ_ONLY_MESSAGE })
    }

    const employee = await getEmployeeByProfile(orgId, profileId, { email: req.userProfile.email })
    if (!employee && (claimSelf || !req.orgPermissions?.is_org_admin)) {
      return res.status(403).json({ error: 'No employee profile linked to your account' })
    }

    const { data: workOrder, error: woError } = await supabaseAdmin
      .from('manual_work_orders')
      .select('id, status, wo_number, assigned_department_id, assigned_location_id, created_by, source_type, work_request_id')
      .eq('org_id', orgId)
      .eq('id', workOrderId)
      .maybeSingle()

    if (woError) throw woError
    if (!workOrder) return res.status(404).json({ error: 'Work order not found' })
    assertCanEditWorkOrderContent({
      status: workOrder.status,
      isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin),
    })
    if (!isAssignableStatus(workOrder.status)) {
      return res.status(400).json({ error: 'Only assigned work orders can be reassigned' })
    }

    const isLH = employee
      ? await isLocationHeadFor(
          orgId,
          employee,
          workOrder.assigned_location_id,
          req.orgPermissions,
        )
      : false
    const atLocation = Boolean(
      employee?.location_id
      && workOrder.assigned_location_id
      && workOrder.assigned_location_id === employee.location_id,
    )

    const respondWithDetail = async () => {
      const detail = await loadWorkOrderDetail(orgId, workOrderId)
      const assignment_actions = await buildAssignmentActions(
        orgId,
        detail,
        employee,
        req.orgPermissions,
      )
      return res.json({ ...detail, assignment_actions })
    }

    // Self-claim: Order To department members, or location-only pool (no Order To dept).
    if (claimSelf) {
      if (!canClaimWorkOrderAssignment(employee, workOrder)) {
        return res.status(403).json({ error: 'You can only claim work orders assigned to your location or department' })
      }
      const current = (await loadAssigneesForWorkOrders(orgId, [workOrderId])).get(workOrderId) || []
      const ids = [...new Set([...current.map((a) => a.id), employee.id])]
      const promoted = await applyTechnicianAssignment(orgId, profileId, workOrder, ids)
      await applyAssignmentNatureChange(orgId, profileId, workOrder, {
        jobNature: req.body?.job_nature,
        priority: req.body?.priority,
      })

      const assignmentPatch = {}
      if (req.body?.work_center !== undefined) assignmentPatch.work_center = req.body.work_center || null
      if (req.body?.priority !== undefined) assignmentPatch.priority = req.body.priority || null
      if (req.body?.planned_start_at !== undefined) assignmentPatch.planned_start_at = req.body.planned_start_at || null
      if (req.body?.planned_end_at !== undefined) assignmentPatch.planned_end_at = req.body.planned_end_at || null
      if (req.body?.special_instructions !== undefined) {
        assignmentPatch.special_instructions = req.body.special_instructions || null
      }

      if (req.body?.start) {
        const actors = await actorsForWorkOrder(req, workOrderId)
        let status = promoted.status
        if (status === 'assigned') {
          const accepted = await updateWorkOrderLifecycle(orgId, profileId, workOrderId, {
            status: 'accepted',
            ...assignmentPatch,
          }, { actors })
          status = accepted.status
        }
        if (status !== 'started') {
          await updateWorkOrderLifecycle(orgId, profileId, workOrderId, {
            status: 'started',
            ...assignmentPatch,
          }, { actors })
        }
      } else if (Object.keys(assignmentPatch).length) {
        await updateWorkOrderLifecycle(
          orgId,
          profileId,
          workOrderId,
          assignmentPatch,
          { actors: await actorsForWorkOrder(req, workOrderId) },
        )
      }
      return respondWithDetail()
    }

    const nextLocationId = req.body?.assigned_location_id !== undefined
      ? (req.body.assigned_location_id || null)
      : workOrder.assigned_location_id
    const nextDepartmentId = req.body?.assigned_department_id !== undefined
      ? (req.body.assigned_department_id || null)
      : workOrder.assigned_department_id
    const hasEmployeeIds = Array.isArray(req.body?.assigned_employee_ids)

    // Location Head of this WO's location may set department and/or employees
    if (isLH && atLocation) {
      if (nextLocationId && nextLocationId !== workOrder.assigned_location_id) {
        return res.status(403).json({ error: 'Location Heads cannot move work orders to another location' })
      }
      const departmentAssignment = await validateAssignedDepartment(
        orgId,
        nextDepartmentId,
        nextLocationId || workOrder.assigned_location_id,
      )
      const scopeLocationId = departmentAssignment?.assigned_location_id || workOrder.assigned_location_id
      const scopeDepartmentId = departmentAssignment?.assigned_department_id || null
      const employeeIds = hasEmployeeIds
        ? await validateAssignedEmployees(orgId, req.body.assigned_employee_ids, {
          locationId: scopeLocationId,
          departmentId: scopeDepartmentId,
        })
        : null

      await applyAssignmentNatureChange(orgId, profileId, workOrder, {
        jobNature: req.body?.job_nature,
        priority: req.body?.priority,
      })

      const updates = {
        assigned_department_id: departmentAssignment?.assigned_department_id ?? null,
        assigned_location_id: departmentAssignment?.assigned_location_id || workOrder.assigned_location_id,
        ...assignmentDetailsFromBody(req.body),
        updated_at: new Date().toISOString(),
      }
      const { error: updateError } = await supabaseAdmin
        .from('manual_work_orders')
        .update(updates)
        .eq('id', workOrderId)
        .eq('org_id', orgId)
      if (updateError) throw updateError

      if (employeeIds) {
        await applyTechnicianAssignment(orgId, profileId, workOrder, employeeIds)
      }
      return respondWithDetail()
    }

    // Order To department head / approver (in that department), or org admin.
    // Department and location stay put. Order From heads cannot assign here.
    const canAssignDepartmentTechnicians = canPatchDepartmentTechnicianAssignment(
      employee,
      workOrder,
      req.orgPermissions,
    )
    if (canAssignDepartmentTechnicians) {
      if (!hasEmployeeIds || req.body.assigned_employee_ids.length === 0) {
        return res.status(400).json({ error: 'Assign at least one technician.' })
      }
      const employeeIds = await validateAssignedEmployees(orgId, req.body.assigned_employee_ids, {
        locationId: workOrder.assigned_location_id,
        departmentId: workOrder.assigned_department_id,
      })
      await applyAssignmentNatureChange(orgId, profileId, workOrder, {
        jobNature: req.body?.job_nature,
        priority: req.body?.priority,
      })
      await applyTechnicianAssignment(orgId, profileId, workOrder, employeeIds)
      const details = assignmentDetailsFromBody(req.body)
      if (Object.keys(details).length) {
        const { error: detailsError } = await supabaseAdmin
          .from('manual_work_orders')
          .update({ ...details, updated_at: new Date().toISOString() })
          .eq('id', workOrderId)
          .eq('org_id', orgId)
        if (detailsError) throw detailsError
      }
      return respondWithDetail()
    }

    return res.status(403).json({ error: 'You do not have permission to reassign this work order' })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/manual/:id/values', canUpdateWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    const { data: existing, error: loadError } = await supabaseAdmin
      .from('manual_work_orders')
      .select('id, status')
      .eq('org_id', orgId)
      .eq('id', req.params.id)
      .maybeSingle()
    if (loadError) throw loadError
    if (!existing) return res.status(404).json({ error: 'Work order not found' })
    assertCanEditWorkOrderContent({
      status: existing.status,
      isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin),
    })

    const values = req.body?.values && typeof req.body.values === 'object' ? req.body.values : {}
    const [fields, settingsMap] = await Promise.all([
      loadOrgWorkOrderFields(orgId),
      loadFieldSettings(orgId),
    ])
    const schema = buildFormSchema(fields, settingsMap)
    const allowedFields = buildAllowedFieldsMap(schema)
    const valueCount = await upsertWorkOrderValues(orgId, req.params.id, values, allowedFields)
    res.json({ id: req.params.id, value_count: valueCount })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/:id/lifecycle', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    const updated = await updateWorkOrderLifecycle(orgId, profileId, req.params.id, req.body || {}, {
      actors: await actorsForWorkOrder(req, req.params.id),
    })
    const detail = await loadWorkOrderDetail(orgId, updated.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/manual/:id/lifecycle', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    const updated = await updateWorkOrderLifecycle(orgId, profileId, req.params.id, req.body || {}, {
      actors: await actorsForWorkOrder(req, req.params.id),
    })
    const detail = await loadWorkOrderDetail(orgId, updated.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.get('/manual/:id/follow-up-tasks', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    const tasks = await listWorkOrderFollowUpTasks(orgId, profileId, req.params.id)
    res.json({ items: tasks })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.get('/manual/:id/daily-logs', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    const payload = await listWorkOrderDailyLogs(orgId, req.params.id)
    res.json(payload)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/manual/:id/daily-logs/start-day', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    await startWorkOrderDay(orgId, profileId, req.params.id, {
      timeZone: req.body?.time_zone || req.body?.timeZone,
      isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin),
    })
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/manual/:id/daily-logs/:logId', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    await updateWorkOrderDailyLog(
      orgId,
      profileId,
      req.params.id,
      req.params.logId,
      req.body || {},
      { isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin) },
    )
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.post('/manual/:id/daily-logs/:logId/end-day', canReadWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    await assertWorkOrderEditor(req, req.params.id)
    await endWorkOrderDay(
      orgId,
      profileId,
      req.params.id,
      req.params.logId,
      req.body || {},
      { isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin) },
    )
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/manual/:id', canUpdateWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const workOrderId = req.params.id

  try {
    await assertWorkOrderEditor(req, workOrderId)
    const { data: existing, error: loadError } = await supabaseAdmin
      .from('manual_work_orders')
      .select('id, status, wo_number, assigned_department_id, assigned_location_id, source_type')
      .eq('org_id', orgId)
      .eq('id', workOrderId)
      .maybeSingle()

    if (loadError) throw loadError
    if (!existing) return res.status(404).json({ error: 'Work order not found' })

    assertCanEditWorkOrderContent({
      status: existing.status,
      isOrgAdmin: Boolean(req.orgPermissions?.is_org_admin),
    })

    const requestedStatus = req.body?.status
    let nextStatus = existing.status
    if (requestedStatus === 'draft') nextStatus = 'draft'
    else if (requestedStatus === 'completed') nextStatus = 'completed'
    else if (requestedStatus === 'created' || requestedStatus === 'assigned') nextStatus = 'assigned'
    else if (typeof requestedStatus === 'string' && requestedStatus !== existing.status) {
      const processSkips = await loadOrgProcessSkips(orgId)
      const allowed = await getAllowedNextWorkOrderStatuses(orgId, existing.status, {
        skipTechnicianAcceptance: Boolean(processSkips.get(workOrderFormIdForSource(existing.source_type))),
      })
      if (!allowed.includes(requestedStatus)) {
        return res.status(400).json({ error: `Invalid status transition to ${requestedStatus}` })
      }
      nextStatus = requestedStatus
    }

    const editor = await getEmployeeByProfile(orgId, req.userProfile.id, { email: req.userProfile.email })
    const canChooseOrderTo = Boolean(req.orgPermissions?.is_org_admin)
      || isOrgAdminAccessRoleName(req.orgPermissions?.access_role?.name)
    const requestedDepartmentId = canChooseOrderTo
      ? (req.body?.assigned_department_id !== undefined
        ? (req.body.assigned_department_id || null)
        : existing.assigned_department_id)
      : (existing.assigned_department_id || editor?.department_id || null)
    const assignedLocationId = req.body?.assigned_location_id !== undefined
      ? (req.body.assigned_location_id || null)
      : existing.assigned_location_id
    const departmentAssignment = await validateAssignedDepartment(
      orgId,
      requestedDepartmentId,
      assignedLocationId,
      { fallbackLocationId: editor?.location_id || existing.assigned_location_id || null },
    )

    const hasEmployeeIds = Array.isArray(req.body?.assigned_employee_ids)
    const assignedEmployeeIds = hasEmployeeIds
      ? await validateAssignedEmployees(
        orgId,
        req.body.assigned_employee_ids,
        { locationId: departmentAssignment?.assigned_location_id || assignedLocationId },
      )
      : null

    const nextDepartmentId = departmentAssignment?.assigned_department_id || null
    if ((nextStatus === 'assigned' || nextStatus === 'completed') && !nextDepartmentId) {
      return res.status(400).json({ error: 'Select an Order to department.' })
    }
    const departmentChanged = nextDepartmentId !== (existing.assigned_department_id || null)

    const updates = {
      status: nextStatus,
      assigned_department_id: nextDepartmentId,
      assigned_location_id: departmentAssignment?.assigned_location_id || assignedLocationId || null,
      updated_at: new Date().toISOString(),
    }
    const transitionProgress = lifecycleProgressPatchForTransition({
      previousStatus: existing.status,
      nextStatus,
      existingProgressPercent: existing.progress_percent,
    })
    if (transitionProgress !== undefined) updates.progress_percent = transitionProgress

    const nativeKeys = [
      'short_description',
      'problem_description',
      'priority',
      'work_center',
      'special_instructions',
      'planned_start_at',
      'planned_end_at',
      'is_breakdown',
      'equipment_id',
      'attachments',
      'form_field_values',
      'vendor_id',
      'vendor_expense',
      'labour_count',
      'work_start_at',
      'work_end_at',
      'job_description',
      'root_cause',
      'action_taken',
      'special_tools_used',
      'safety_precautions',
      'lessons_learned',
      'execution_remarks',
      'material_consumed',
      'permit_required',
      'permit_types',
      'permit_number',
      'permit_issue_at',
      'permit_expiry_at',
    ]
    const touchesNative = nativeKeys.some((key) => Object.prototype.hasOwnProperty.call(req.body || {}, key))
    if (touchesNative) {
      const fieldLimits = await getTextFieldLimitsMap(orgId)
      const nativeFields = nativeManualWorkOrderFields(req.body, fieldLimits)
      for (const key of nativeKeys) {
        if (key in (req.body || {})) updates[key] = nativeFields[key]
      }
      if ('short_description' in req.body || 'problem_description' in req.body) {
        updates.short_description = nativeFields.short_description
        updates.problem_description = nativeFields.problem_description
      }
    }
    if ('checklist_template_id' in (req.body || {})) {
      if (req.body.checklist_template_id) {
        const template = await assertChecklistForForm(orgId, req.body.checklist_template_id, 'work_orders.manual')
        updates.checklist_template_id = template.id
        updates.checklist_snapshot = await snapshotChecklistTemplate(orgId, template.id) || {}
      } else {
        updates.checklist_template_id = null
      }
    }

    if (
      (nextStatus === 'assigned' || nextStatus === 'completed')
      && existing.status === 'draft'
      && !existing.wo_number
    ) {
      const deptId = updates.assigned_department_id
      if (deptId) {
        updates.wo_number = await generateWorkOrderNumber(orgId, deptId)
        updates.source_type = 'manual'
      }
    }

    const { data: workOrder, error: updateError } = await supabaseAdmin
      .from('manual_work_orders')
      .update(updates)
      .eq('id', workOrderId)
      .eq('org_id', orgId)
      .select('*')
      .single()

    if (updateError) throw updateError

    if (assignedEmployeeIds) {
      await syncWorkOrderAssignees(orgId, workOrderId, assignedEmployeeIds)
      await promoteIfAcceptanceSkipped(orgId, workOrder, assignedEmployeeIds.length)
    } else if (departmentChanged) {
      await syncWorkOrderAssignees(orgId, workOrderId, [])
    }

    let valueCount = 0
    if (req.body?.values && typeof req.body.values === 'object') {
      const [fields, settingsMap] = await Promise.all([
        loadOrgWorkOrderFields(orgId),
        loadFieldSettings(orgId),
      ])
      const schema = buildFormSchema(fields, settingsMap)
      const allowedFields = buildAllowedFieldsMap(schema)
      valueCount = await upsertWorkOrderValues(orgId, workOrderId, req.body.values, allowedFields)
    }

    const enriched = await enrichWorkOrderRow(orgId, workOrder)
    res.json({ ...enriched, value_count: valueCount })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.delete('/manual/:id', canDeleteWorkOrders, assertOrgOwnership('manual_work_orders'), async (req, res) => {
  const orgId = req.userProfile.org_id
  const workOrderId = req.params.id

  try {
    const actors = await actorsForWorkOrder(req, workOrderId)
    if (isOrderFromOnlyViewer(actors)) {
      return res.status(403).json({ error: ORDER_FROM_READ_ONLY_MESSAGE })
    }
    const { data: existing, error: loadError } = await supabaseAdmin
      .from('manual_work_orders')
      .select('id')
      .eq('org_id', orgId)
      .eq('id', workOrderId)
      .maybeSingle()

    if (loadError) throw loadError
    if (!existing) return res.status(404).json({ error: 'Work order not found' })

    // Best-effort cleanup of uploaded files under this work order folder
    const folderPrefix = `${orgId}/${workOrderId}`
    try {
      const { data: files } = await supabaseAdmin.storage
        .from('work-order-assets')
        .list(folderPrefix, { limit: 1000 })
      if (files?.length) {
        const paths = files.map((file) => `${folderPrefix}/${file.name}`)
        await supabaseAdmin.storage.from('work-order-assets').remove(paths)
      }
    } catch {
      // Storage cleanup is best-effort; DB delete still proceeds
    }

    const { error: deleteError } = await supabaseAdmin
      .from('manual_work_orders')
      .delete()
      .eq('id', workOrderId)
      .eq('org_id', orgId)

    if (deleteError) throw deleteError
    res.json({ id: workOrderId, deleted: true })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

const DASHBOARD_STATUS_KEYS = ['assigned', 'accepted', 'in_progress', 'completed', 'verified', 'closed', 'draft']

function applyDashboardFilters(query, { orgId, locationId, dateFrom, dateTo }) {
  query = query.eq('org_id', orgId)
  if (locationId) query = query.eq('assigned_location_id', locationId)
  if (dateFrom) query = query.gte('created_at', new Date(dateFrom).toISOString())
  if (dateTo) {
    query = query.lte('created_at', new Date(`${dateTo}T23:59:59.999`).toISOString())
  }
  return query
}

function finiteCount(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function statusPercent(count, total) {
  if (!total) return 0
  const pct = Math.round((count / total) * 1000) / 10
  return Number.isFinite(pct) ? pct : 0
}

function formatTrendLabel(isoDay) {
  const text = isoDay instanceof Date ? isoDay.toISOString().slice(0, 10) : String(isoDay || '').slice(0, 10)
  return formatDisplayDate(text)
}

function dashboardDateBounds(dateFrom, dateTo) {
  return {
    dateFromIso: dateFrom ? new Date(dateFrom).toISOString() : null,
    dateToIso: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : null,
  }
}

function assembleDashboardPayload({ byStatus, byLocation, locations, last30, prev30, trend, recentRows }) {
  const statusMap = new Map()
  for (const row of byStatus || []) {
    if (!row?.status) continue
    statusMap.set(row.status, finiteCount(row.count) + (statusMap.get(row.status) || 0))
  }

  const total = [...statusMap.values()].reduce((sum, count) => sum + count, 0)
  const draft = statusMap.get('draft') || 0
  const assigned = statusMap.get('assigned') || 0
  const inProgress = statusMap.get('in_progress') || 0
  const completed = statusMap.get('completed') || 0
  const open = WO_OPEN_LIST_STATUSES.reduce((sum, status) => sum + (statusMap.get(status) || 0), 0)
  const last30Count = finiteCount(last30)
  const prev30Count = finiteCount(prev30)
  const rawTrendPercent = !prev30Count
    ? (last30Count > 0 ? 100 : 0)
    : Math.round(((last30Count - prev30Count) / prev30Count) * 1000) / 10
  const trendPercent = Number.isFinite(rawTrendPercent) ? rawTrendPercent : 0

  const locationNames = new Map((locations || []).map((loc) => [loc.id, loc.name]))
  const location_breakdown = (byLocation || [])
    .map((row) => ({
      name: row.assigned_location_id
        ? (locationNames.get(row.assigned_location_id) || 'Unknown location')
        : 'Unassigned',
      count: finiteCount(row.count),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  const recent_orders = (recentRows || []).map((row) => {
    const shortText = plainTextFromRich(row.short_description)
    const problemText = plainTextFromRich(row.problem_description)
    return {
      id: row.id,
      wo_number: resolveDisplayWoNumber(row),
      title: shortText || problemText.slice(0, 80) || 'Work order',
      summary: shortText || problemText.slice(0, 120) || 'Work order',
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      created_by: row.created_by,
      location_id: row.assigned_location_id,
      location_name: locationNames.get(row.assigned_location_id) || null,
    }
  })

  return {
    stats: {
      total,
      created: total,
      draft,
      assigned,
      received: open,
      open,
      inProgress,
      completed,
      overdue: 0,
      trendPercent,
      slaPercent: null,
      slaTrend: null,
    },
    recent_orders,
    status_breakdown: DASHBOARD_STATUS_KEYS.map((status) => {
      const count = statusMap.get(status) || 0
      return { status, count, percent: statusPercent(count, total) }
    }),
    location_breakdown,
    trend_data: (trend || []).map((row) => ({
      date: row.date || formatTrendLabel(row.day),
      value: finiteCount(row.value ?? row.count),
    })),
    received_count: open,
  }
}

let dashboardRpcAvailable = true

async function loadDashboardAggregates(orgId, filters) {
  if (dashboardRpcAvailable) {
    try {
      return await loadDashboardAggregatesRpc(orgId, filters)
    } catch (err) {
      const message = String(err?.message || err?.code || '')
      if (/could not find the function|PGRST202|does not exist/i.test(message)) {
        dashboardRpcAvailable = false
      }
    }
  }
  return loadDashboardAggregatesFallback(orgId, filters)
}

async function loadDashboardAggregatesRpc(orgId, { locationId, dateFrom, dateTo }) {
  const { dateFromIso, dateToIso } = dashboardDateBounds(dateFrom, dateTo)
  const { data, error } = await supabaseAdmin.rpc('work_order_dashboard_stats', {
    p_org_id: orgId,
    p_location_id: locationId || null,
    p_date_from: dateFromIso,
    p_date_to: dateToIso,
  })
  if (error) throw error
  if (data && typeof data === 'string') {
    try {
      return JSON.parse(data)
    } catch {
      return {}
    }
  }
  return data || {}
}

async function loadDashboardAggregatesFallback(orgId, filters) {
  const recentResult = await applyDashboardFilters(
    supabaseAdmin
      .from('manual_work_orders')
      .select('id, status, wo_number, created_at, updated_at, created_by, assigned_location_id, work_request_id, short_description')
      .order('created_at', { ascending: false })
      .limit(10),
    { orgId, ...filters },
  )
  if (recentResult.error) throw recentResult.error
  const todayUtc = new Date()
  todayUtc.setUTCHours(0, 0, 0, 0)
  const trend = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(todayUtc)
    day.setUTCDate(todayUtc.getUTCDate() - (6 - index))
    return { day: day.toISOString().slice(0, 10), count: 0 }
  })
  return {
    by_status: [],
    by_location: [],
    last30: 0,
    prev30: 0,
    trend,
    recent: recentResult.data || [],
  }
}

router.get('/dashboard', canReadWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const scopedLocationId = getScopedLocationId(req.orgPermissions)
  const locationFilter = typeof req.query.location_id === 'string' ? req.query.location_id : null
  const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from : null
  const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to : null
  const locationId = scopedLocationId
    || (locationFilter && locationFilter !== 'all' ? locationFilter : null)
  const filters = { locationId, dateFrom, dateTo }

  try {
    const [aggregates, locationRows] = await Promise.all([
      loadDashboardAggregates(orgId, filters),
      supabaseAdmin.from('org_locations').select('id, name').eq('org_id', orgId).eq('is_active', true),
    ])
    if (locationRows.error) throw locationRows.error

    const recentSource = aggregates.recent || []
    let recentRows = recentSource
    if (recentSource.length) {
      const missingWr = recentSource.some((row) => !row.work_request_id)
      if (missingWr) {
        const ids = recentSource.map((row) => row.id).filter(Boolean)
        const { data: woRows } = await supabaseAdmin
          .from('manual_work_orders')
          .select('id, work_request_id, short_description')
          .eq('org_id', orgId)
          .in('id', ids)
        const extra = new Map((woRows || []).map((row) => [row.id, row]))
        recentRows = recentSource.map((row) => ({
          ...row,
          work_request_id: row.work_request_id || extra.get(row.id)?.work_request_id,
          short_description: row.short_description ?? extra.get(row.id)?.short_description,
        }))
      }
      recentRows = await attachSummaries(orgId, recentRows)
    }

    const payload = assembleDashboardPayload({
      byStatus: aggregates.by_status,
      byLocation: aggregates.by_location,
      locations: locationRows.data || [],
      last30: aggregates.last30,
      prev30: aggregates.prev30,
      trend: aggregates.trend,
      recentRows,
    })

    res.json({
      ...payload,
      locations: (locationRows.data || []).map((loc) => ({ id: loc.id, name: loc.name })),
      scoped_location_id: scopedLocationId,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export async function countWorkOrderTabs(orgId, profile, orgPermissions, { employee: knownEmployee = null } = {}) {
  const scopedLocationId = getScopedLocationId(orgPermissions)
  const employee = knownEmployee || await getEmployeeByProfile(orgId, profile.id, { email: profile.email })

  let scheduledCountQuery = supabaseAdmin
    .from('manual_work_orders')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('source_type', SCHEDULED_WO_SOURCE)
    .neq('status', 'draft')
  if (scopedLocationId) {
    scheduledCountQuery = scheduledCountQuery.eq('assigned_location_id', scopedLocationId)
  }

  const canViewOrderToTabs = hasOrderToTabAccess(employee, orgPermissions)
  const [allResult, unassignedResult, assigned, scheduledResult, manualResult] = await Promise.all([
    canViewOrderToTabs
      ? countVisibleReceivedWorkOrders(orgId, profile, employee, orgPermissions, { status: 'all' })
      : 0,
    canViewOrderToTabs
      ? countUnassignedOrderToWorkOrders(orgId, profile, employee, orgPermissions, { status: 'all' })
      : 0,
    countAssignedByMe(orgId, profile),
    scheduledCountQuery.then(({ count, error }) => {
      if (error) throw error
      return count || 0
    }),
    countManualCreatedAssigned(orgId, profile),
  ])

  return {
    all: allResult,
    received: allResult,
    unassigned: unassignedResult,
    assigned,
    scheduled: scheduledResult,
    manual: manualResult,
  }
}

router.get('/counts', canReadWorkOrders, async (req, res) => {
  try {
    const counts = await countWorkOrderTabs(
      req.userProfile.org_id,
      req.userProfile,
      req.orgPermissions,
    )
    res.json(counts)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/manual/orders', canReadWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const { limit, offset } = parsePagination(req.query)
  try {
    const controls = parseListControls(req.query)
    controls.sortBy = req.query.sort_by || ''
    const rows = await listManualCreatedAssignedWorkOrders(orgId, req.userProfile, {
      limit: controls.exportCsv ? 5000 : limit,
      offset: controls.exportCsv ? 0 : offset,
      search: req.query.search,
      controls,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'work-orders.xlsx', rows.items || [], await withCatalogColumns(orgId, WO_CSV_COLUMNS))
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/manual/orders/:id', requireWorkRecordView, async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    if (!detail) return res.status(404).json({ error: 'Not found' })
    res.json(detail)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/assigned', canReadWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const { limit, offset } = parsePagination(req.query)
  try {
    const controls = parseListControls(req.query)
    controls.sortBy = req.query.sort_by || ''
    const rows = await listAssignedByMeWorkOrders(orgId, req.userProfile, {
      limit: controls.exportCsv ? 5000 : limit,
      offset: controls.exportCsv ? 0 : offset,
      search: req.query.search,
      controls,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'work-orders.xlsx', rows.items || [], await withCatalogColumns(orgId, WO_CSV_COLUMNS))
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/assigned/:id', requireWorkRecordView, async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    if (!detail) return res.status(404).json({ error: 'Not found' })
    res.json(detail)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/scheduled', canReadWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const { limit, offset } = parsePagination(req.query)
  const scopedLocationId = getScopedLocationId(req.orgPermissions)
  try {
    const searchColumns = ['wo_number', 'short_description', 'problem_description']
    const controls = parseListControls(req.query)
    controls.sortBy = req.query.sort_by || ''
    const pageLimit = controls.exportCsv ? 5000 : limit
    const pageOffset = controls.exportCsv ? 0 : offset
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_LIST_SELECT, { count: 'exact' })
      .eq('org_id', orgId)
      .eq('source_type', SCHEDULED_WO_SOURCE)

    if (scopedLocationId) query = query.eq('assigned_location_id', scopedLocationId)
    query = applyIlikeSearch(query, req.query.search, searchColumns)
    query = applyWorkOrderListControls(query, controls, (sorted) => (
      sorted.order('scheduled_at', { ascending: false }).order('created_at', { ascending: false })
    ))
    query = query.range(pageOffset, pageOffset + pageLimit - 1)

    const [{ data, error, count }, status_counts] = await Promise.all([
      query,
      countStatusesViaRpc(
        'count_manual_work_orders_by_status',
        {
          p_org_id: orgId,
          p_location_id: scopedLocationId || null,
          p_profile_id: null,
          p_source_type: SCHEDULED_WO_SOURCE,
          p_search: req.query.search ? String(req.query.search).trim() || null : null,
        },
        () => [],
      ),
    ])
    if (error) throw error
    const rows = await buildWorkOrderListResponse(orgId, data || [])
    if (controls.exportCsv) {
      await sendExcel(res, 'scheduled-work-orders.xlsx', rows, await withCatalogColumns(orgId, SCHEDULED_WO_CSV_COLUMNS))
      return
    }
    res.json(listEnvelope(rows, { total: count || 0, limit, offset, status_counts }))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/scheduled/:id', requireWorkRecordView, async (req, res) => {
  const orgId = req.userProfile.org_id
  try {
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    if (!detail) return res.status(404).json({ error: 'Not found' })
    res.json(detail)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

async function handleAllWorkOrdersList(req, res) {
  const orgId = req.userProfile.org_id
  const { limit, offset } = parsePagination(req.query)
  try {
    const controls = parseListControls(req.query)
    controls.sortBy = req.query.sort_by || ''
    const rows = await listReceivedWorkOrders(orgId, req.userProfile, {
      limit: controls.exportCsv ? 5000 : limit,
      offset: controls.exportCsv ? 0 : offset,
      search: req.query.search,
      session: req.orgPermissions,
      controls,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'work-orders.xlsx', rows.items || [], await withCatalogColumns(orgId, WO_CSV_COLUMNS))
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}

router.get('/all', canReadWorkOrders, handleAllWorkOrdersList)
router.get('/received', canReadWorkOrders, handleAllWorkOrdersList)

router.get('/unassigned', canReadWorkOrders, async (req, res) => {
  const orgId = req.userProfile.org_id
  const { limit, offset } = parsePagination(req.query)
  try {
    const controls = parseListControls(req.query)
    controls.sortBy = req.query.sort_by || ''
    const rows = await listUnassignedWorkOrders(orgId, req.userProfile, {
      limit: controls.exportCsv ? 5000 : limit,
      offset: controls.exportCsv ? 0 : offset,
      search: req.query.search,
      session: req.orgPermissions,
      controls,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'work-orders.xlsx', rows.items || [], await withCatalogColumns(orgId, WO_CSV_COLUMNS))
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

async function handleOrderToWorkOrderDetail(req, res) {
  const orgId = req.userProfile.org_id
  const profileId = req.userProfile.id
  try {
    const employee = await getEmployeeByProfile(orgId, profileId, { email: req.userProfile.email })
    const detail = await loadWorkOrderDetail(orgId, req.params.id)
    if (!detail) return res.status(404).json({ error: 'Not found' })

    const inOrderToFlow = Boolean(
      hasOrderToTabAccess(employee, req.orgPermissions)
      && !isScheduledWorkOrder(detail)
      && await employeeCanViewReceivedWorkOrder(
        orgId,
        employee,
        detail,
        req.userProfile,
        req.orgPermissions,
      ),
    )
    if (!inOrderToFlow) {
      res.json(detail)
      return
    }

    const assignment_actions = await buildAssignmentActions(
      orgId,
      detail,
      employee,
      req.orgPermissions,
    )
    res.json({ ...detail, assignment_actions })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}

router.get('/all/:id', requireWorkRecordView, handleOrderToWorkOrderDetail)
router.get('/unassigned/:id', requireWorkRecordView, handleOrderToWorkOrderDetail)
router.get('/received/:id', requireWorkRecordView, handleOrderToWorkOrderDetail)

export default router
