import { FILLED_BY_LABELS, normalizeFilledBy, parseLayoutId } from './formLayoutIds.js'

export { FILLED_BY_LABELS }

export function resolveFormActors({
  formId,
  isOrgAdmin = false,
  profileId = null,
  employeeId = null,
  isDepartmentHead = false,
  employeeDepartmentId = null,
  canApproveIncoming = false,
  isSupervisor = false,
  record = null,
  isCreate = false,
} = {}) {
  const creatorProfileId = record?.requested_by
    || record?.created_by
    || record?.created_by_profile_id
    || null
  const isCreator = isCreate
    ? Boolean(profileId)
    : Boolean(profileId && creatorProfileId && String(profileId) === String(creatorProfileId))

  const orderToDeptId = record?.order_to_department_id
    || record?.assigned_department_id
    || null
  const orderFromDeptId = record?.order_from_department_id || null
  const isOrderToDeptHead = Boolean(
    orderToDeptId
    && employeeDepartmentId
    && String(orderToDeptId) === String(employeeDepartmentId)
    && (isDepartmentHead || canApproveIncoming),
  )
  // Order From may edit the work request. On a work order they are view-only
  // when their department is Order From and not also Order To.
  const isOrderFromDepartment = Boolean(
    String(formId || '').startsWith('work_orders.')
    && orderFromDeptId
    && employeeDepartmentId
    && String(orderFromDeptId) === String(employeeDepartmentId)
    && String(orderFromDeptId) !== String(orderToDeptId || ''),
  )

  const assigneeIds = new Set()
  for (const row of record?.assignees || []) {
    const id = row?.id || row?.employee_id || row
    if (id) assigneeIds.add(String(id))
  }
  for (const id of record?.technician_ids || []) {
    if (id) assigneeIds.add(String(id))
  }
  if (record?.assigned_technician_id) {
    assigneeIds.add(String(record.assigned_technician_id))
  }
  const isTechnician = Boolean(employeeId && assigneeIds.has(String(employeeId)))

  return {
    formId: formId || null,
    isOrgAdmin: Boolean(isOrgAdmin),
    isCreator,
    isOrderToDeptHead,
    isOrderFromDepartment,
    isTechnician,
    isSupervisor: Boolean(isSupervisor || isOrgAdmin),
    isCreate: Boolean(isCreate),
  }
}

/**
 * Approving Work Order is supervisor closeout only inside Order To.
 * A named supervisor and org admin keep closeout on any department.
 */
export function resolveWorkOrderSupervisor({
  isOrgAdmin = false,
  canApproveWorkOrders = false,
  profileId = null,
  employeeDepartmentId = null,
  record = null,
} = {}) {
  if (isOrgAdmin) return true
  if (
    record?.supervisor_id
    && profileId
    && String(record.supervisor_id) === String(profileId)
  ) {
    return true
  }
  const orderToDeptId = record?.order_to_department_id
    || record?.assigned_department_id
    || null
  return Boolean(
    canApproveWorkOrders
    && orderToDeptId
    && employeeDepartmentId
    && String(orderToDeptId) === String(employeeDepartmentId),
  )
}

/** Order From viewer who is not also executing the work order. */
export function isOrderFromOnlyViewer(actors = {}) {
  return Boolean(
    actors?.isOrderFromDepartment
    && !actors?.isOrgAdmin
    && !actors?.isTechnician
    && !actors?.isOrderToDeptHead,
  )
}

export function canEditFilledBy(filledBy, actors = {}) {
  const role = normalizeFilledBy(filledBy)
  if (actors?.isOrgAdmin) return true
  if (isOrderFromOnlyViewer(actors)) return false
  if (role === 'any') return true
  if (role === 'technician') return Boolean(actors?.isTechnician)
  if (role === 'creator') return Boolean(actors?.isCreator)
  if (role === 'order_to_dept_head') {
    return Boolean(actors?.isOrderToDeptHead || actors?.isTechnician)
  }
  if (role === 'supervisor') return Boolean(actors?.isSupervisor)
  return true
}

/**
 * Status / progress / action remarks on a work order.
 * Assignees and Order-To department heads only (plus org admin).
 * Work-request creators and bare module-update users are excluded.
 */
export function canEditWorkOrderStatusProgressRemarks(actors = {}) {
  if (isOrderFromOnlyViewer(actors)) return false
  return Boolean(
    actors?.isOrgAdmin
    || actors?.isTechnician
    || actors?.isOrderToDeptHead,
  )
}

/** Verify / close / return-for-rework. */
export function canEditWorkOrderSupervisorStatus(actors = {}) {
  if (isOrderFromOnlyViewer(actors)) return false
  return Boolean(
    actors?.isOrgAdmin
    || actors?.isSupervisor
    || actors?.isOrderToDeptHead,
  )
}

export const WORK_ORDER_SUPERVISOR_STATUSES = Object.freeze([
  'verified',
  'closed',
  'returned_rework',
])

export function canChangeWorkOrderStatus(actors = {}, nextStatus) {
  if (WORK_ORDER_SUPERVISOR_STATUSES.includes(String(nextStatus || ''))) {
    return canEditWorkOrderSupervisorStatus(actors)
  }
  return canEditWorkOrderStatusProgressRemarks(actors)
}

export function filledByLabel(filledBy) {
  const role = normalizeFilledBy(filledBy)
  return FILLED_BY_LABELS[role] || FILLED_BY_LABELS.any
}

export function buildFieldFillershipMap(layout) {
  const sectionById = new Map(
    (layout?.sections || []).map((section) => [section.id, normalizeFilledBy(section.filledBy)]),
  )
  const map = new Map()
  for (const field of layout?.fields || []) {
    map.set(field.id, sectionById.get(field.sectionId) || 'any')
  }
  for (const group of layout?.groups || []) {
    map.set(group.id, sectionById.get(group.sectionId) || 'any')
  }
  return map
}

export function partitionValuesByFillership(layout, values, actors) {
  const map = buildFieldFillershipMap(layout)
  const allowed = {}
  const rejected = []
  for (const [fieldId, value] of Object.entries(values || {})) {
    const filledBy = map.get(fieldId)
    if (filledBy == null) {
      allowed[fieldId] = value
      continue
    }
    if (canEditFilledBy(filledBy, actors)) {
      allowed[fieldId] = value
    } else {
      rejected.push(fieldId)
    }
  }
  return { allowed, rejected }
}

export function isLayoutGroupId(id) {
  return parseLayoutId(id).kind === 'group'
}
