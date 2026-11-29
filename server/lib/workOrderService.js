import { supabaseAdmin } from '../services/supabase.js'
import { notifyWorkOrderParties } from '../services/notifications.js'
import { loadTimelineActors } from './timelineActors.js'
import {
  clipDosDontsValue,
  clipMaterialConsumedValue,
  clipTrimmedToLimit,
  getTextFieldLimitsMap,
} from './textFieldLimits.js'
import { completionRequiredFromLayout, filledByForNativeKey, layoutHasSystemKey, workOrderFormIdForSource } from './workOrderForms.js'
import {
  canChangeWorkOrderStatus,
  canEditFilledBy,
  canEditWorkOrderStatusProgressRemarks,
} from './formFillership.js'
import { assertCanEditWorkOrderContent, isScheduledWorkOrder } from './workOrderOrigin.js'
import {
  WORK_ORDER_PROGRESS_BY_STATUS,
  lifecycleProgressPatchForTransition,
} from './statusProgress.js'
import { resolveVendorCurrency } from '../shared/currencies.js'

export const WO_STATUSES = [
  'draft',
  'assigned',
  'accepted',
  'started',
  'in_progress',
  'waiting_material',
  'waiting_shutdown',
  'on_hold',
  'completed',
  'verified',
  'closed',
  'returned_rework',
]

export const WO_ACTIVE_STATUSES = WO_STATUSES.filter((s) => s !== 'draft' && s !== 'closed')

export const WO_OPEN_LIST_STATUSES = [
  'assigned',
  'accepted',
  'started',
  'in_progress',
  'waiting_material',
  'waiting_shutdown',
  'on_hold',
  'returned_rework',
]

export const WO_ASSIGNED_LIST_STATUSES = WO_STATUSES.filter((status) => status !== 'draft')

export const PERMIT_TYPES = [
  'hot_work',
  'cold_work',
  'confined_space',
  'excavation',
  'electrical_isolation',
  'loto',
  'height_work',
  'radiography',
]

export const SOURCE_TYPES = [
  'approved_work_request',
  'preventive_maintenance',
  'manual',
  'breakdown',
  'user_self_request',
]

/** Allowed transitions: from → to[] */
export const STATUS_TRANSITIONS = {
  draft: ['assigned'],
  assigned: ['accepted', 'returned_rework'],
  accepted: ['started'],
  started: ['in_progress', 'waiting_material', 'waiting_shutdown', 'on_hold', 'completed'],
  in_progress: ['waiting_material', 'waiting_shutdown', 'on_hold', 'completed'],
  waiting_material: ['in_progress', 'started', 'on_hold', 'completed'],
  waiting_shutdown: ['in_progress', 'started', 'on_hold', 'completed'],
  on_hold: ['in_progress', 'started', 'waiting_material', 'waiting_shutdown'],
  returned_rework: ['assigned', 'accepted', 'started', 'in_progress'],
  completed: ['verified', 'returned_rework'],
  verified: ['closed', 'returned_rework'],
  closed: [],
}

function formatSeqDate(date = new Date()) {
  const yy = String(date.getUTCFullYear()).slice(-2)
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(date.getUTCDate()).padStart(2, '0')
  return { label: `${yy}${mm}${dd}`, iso: date.toISOString().slice(0, 10) }
}

function sanitizeDeptCode(code) {
  return String(code || 'GEN')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'GEN'
}

export async function generateWorkOrderNumber(orgId, departmentId, { prefix = 'WO' } = {}) {
  const { data: dept, error: deptError } = await supabaseAdmin
    .from('departments')
    .select('code')
    .eq('org_id', orgId)
    .eq('id', departmentId)
    .maybeSingle()

  if (deptError) throw deptError
  const code = sanitizeDeptCode(dept?.code)
  const { label, iso } = formatSeqDate()
  const safePrefix = String(prefix || 'WO')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    || 'WO'

  const { data: existing, error: readError } = await supabaseAdmin
    .from('work_order_daily_sequences')
    .select('last_number')
    .eq('org_id', orgId)
    .eq('department_id', departmentId)
    .eq('seq_date', iso)
    .maybeSingle()

  if (readError) throw readError

  const next = (existing?.last_number || 0) + 1

  const { error: upsertError } = await supabaseAdmin
    .from('work_order_daily_sequences')
    .upsert(
      {
        org_id: orgId,
        department_id: departmentId,
        seq_date: iso,
        last_number: next,
      },
      { onConflict: 'org_id,department_id,seq_date' },
    )

  if (upsertError) throw upsertError

  return `${safePrefix}-${code}-${label}-${String(next).padStart(4, '0')}`
}

export async function addWorkOrderTimelineEvent(
  orgId,
  workOrderId,
  eventType,
  message,
  actorId,
  { previousStatus = null, newStatus = null, remarks = null, metadata = {} } = {},
) {
  const { error } = await supabaseAdmin.from('work_order_timeline').insert({
    org_id: orgId,
    work_order_id: workOrderId,
    event_type: eventType,
    message,
    actor_id: actorId,
    previous_status: previousStatus,
    new_status: newStatus,
    remarks,
    metadata,
  })
  if (error) throw error
}

export async function addWorkOrderAuditEntry(
  orgId,
  workOrderId,
  actorId,
  action,
  { previousStatus = null, newStatus = null, remarks = null, departmentId = null, metadata = {} } = {},
) {
  const { error } = await supabaseAdmin.from('work_order_audit_log').insert({
    org_id: orgId,
    work_order_id: workOrderId,
    actor_id: actorId,
    department_id: departmentId,
    action,
    previous_status: previousStatus,
    new_status: newStatus,
    remarks,
    metadata,
  })
  if (error) throw error
}

export function formatTechnicianAssignmentMessage(names) {
  const list = (names || []).map((name) => String(name || '').trim()).filter(Boolean)
  if (list.length === 1) return `Technician assigned: ${list[0]}.`
  if (list.length > 1) return `Technicians assigned: ${list.join(', ')}.`
  return null
}

export async function recordTechnicianAssignment(orgId, actorId, workOrder, employeeIds) {
  const ids = [...new Set((employeeIds || []).filter(Boolean))]
  let names = []
  if (ids.length) {
    const { data, error } = await supabaseAdmin
      .from('org_employees')
      .select('id, name')
      .eq('org_id', orgId)
      .in('id', ids)
    if (error) throw error
    const nameById = new Map((data || []).map((row) => [row.id, row.name]))
    names = ids.map((id) => nameById.get(id)).filter(Boolean)
  }
  const message = formatTechnicianAssignmentMessage(names)
    || (ids.length ? 'Technician assigned.' : 'Technicians unassigned.')

  await addWorkOrderTimelineEvent(
    orgId,
    workOrder.id,
    'technician_assigned',
    message,
    actorId,
    { newStatus: workOrder.status || null, metadata: { assignee_ids: ids } },
  )

  if (workOrder.work_request_id) {
    await syncWorkRequestFromWorkOrder(
      orgId,
      workOrder,
      'technician_assigned',
      message,
      actorId,
      { assignee_ids: ids },
    )
  }
}

export async function syncWorkRequestFromWorkOrder(orgId, workOrder, eventType, message, actorId, metadata = {}) {
  if (!workOrder?.work_request_id) return

  const now = new Date().toISOString()
  const { error: updateError } = await supabaseAdmin
    .from('work_requests')
    .update({
      execution_status: workOrder.status,
      updated_at: now,
    })
    .eq('org_id', orgId)
    .eq('id', workOrder.work_request_id)

  if (updateError) throw updateError

  const { error: timelineError } = await supabaseAdmin.from('work_request_timeline').insert({
    org_id: orgId,
    work_request_id: workOrder.work_request_id,
    event_type: eventType,
    message,
    actor_id: actorId,
    metadata: {
      ...metadata,
      work_order_id: workOrder.id,
      wo_number: workOrder.wo_number || null,
      status: workOrder.status,
    },
  })
  if (timelineError) throw timelineError
}

export function assertValidTransition(fromStatus, toStatus) {
  const allowed = STATUS_TRANSITIONS[fromStatus] || []
  if (!allowed.includes(toStatus)) {
    const err = new Error(
      `Cannot change status from ${fromStatus.replace(/_/g, ' ')} to ${toStatus.replace(/_/g, ' ')}.`,
    )
    err.status = 400
    throw err
  }
}

export function isPermitComplete(workOrder) {
  if (!workOrder?.permit_required) return true
  const types = Array.isArray(workOrder.permit_types) ? workOrder.permit_types : []
  if (!types.length) return false

  const details = Array.isArray(workOrder.permit_details) ? workOrder.permit_details : []
  if (details.length) {
    return types.every((type) => {
      const row = details.find((item) => item?.type === type)
      return Boolean(row && String(row.number || '').trim() && row.issue_at)
    })
  }

  // Legacy single permit fields
  return Boolean(
    String(workOrder.permit_number || '').trim()
    && workOrder.permit_issue_at,
  )
}

export async function allowedPermitTypeValues(orgId, sourceType) {
  try {
    const { workOrderFormIdForSource } = await import('./workOrderForms.js')
    const { resolvePermitTypeChoiceList } = await import('./formFieldMasters.js')
    const formId = workOrderFormIdForSource(sourceType)
    const choice = await resolvePermitTypeChoiceList(orgId, formId)
    const values = (choice.options || [])
      .map((item) => String(item?.value || item?.label || '').trim())
      .filter(Boolean)
    return values.length ? values : [...PERMIT_TYPES]
  } catch {
    return [...PERMIT_TYPES]
  }
}

function sanitizePermitDetails(raw, allowedTypes = PERMIT_TYPES) {
  const allowed = new Set(allowedTypes)
  const list = Array.isArray(raw) ? raw : []
  const byType = new Map()
  for (const row of list) {
    const type = String(row?.type || '').trim()
    if (!allowed.has(type) || byType.has(type)) continue
    byType.set(type, {
      type,
      number: String(row?.number || '').trim(),
      issue_at: row?.issue_at || null,
      expiry_at: row?.expiry_at || null,
    })
  }
  return [...byType.values()]
}

export function validatePermitForStart(workOrder) {
  if (!isPermitComplete(workOrder)) {
    const err = new Error(
      'Permit details must be completed before starting work when a permit is required.',
    )
    err.status = 400
    throw err
  }
}

function checklistFieldComplete(field, value) {
  if (field.field_type === 'checkbox') return value === true
  if (value == null) return false
  return String(value).trim() !== ''
}

export function validateCompletionFields(workOrder, layout = null) {
  const missing = []
  const required = completionRequiredFromLayout(layout)
  for (const [key, label] of required) {
    const value = workOrder?.[key]
    if (value == null || (typeof value === 'string' && !value.trim())) {
      missing.push(label)
    }
  }
  if (!workOrder?.work_duration_hours && workOrder?.work_start_at && workOrder?.work_end_at) {
    // duration can be auto-calculated later; not blocking if times exist
  } else if (workOrder?.work_start_at && workOrder?.work_end_at && !workOrder?.work_duration_hours) {
    // ok — will compute on save
  }

  const permitOnLayout = !layout || layoutHasSystemKey(layout, 'permit_details')
  if (permitOnLayout && workOrder?.permit_required && !isPermitComplete(workOrder)) {
    missing.push('Permit details')
  }

  const checklistFields = (workOrder?.checklist_snapshot?.fields || []).filter((field) => field.section_id)
  if (checklistFields.length) {
    const values = workOrder?.checklist_values && typeof workOrder.checklist_values === 'object'
      ? workOrder.checklist_values
      : {}
    const incomplete = checklistFields.filter((field) => !checklistFieldComplete(field, values[field.id]))
    if (incomplete.length) {
      const err = new Error('Complete the checklist before marking this work order completed.')
      err.status = 400
      throw err
    }
  }

  if (missing.length) {
    const err = new Error(`Complete required fields before marking completed: ${missing.join(', ')}.`)
    err.status = 400
    throw err
  }
}

function hoursBetween(startAt, endAt) {
  if (!startAt || !endAt) return null
  const start = new Date(startAt).getTime()
  const end = new Date(endAt).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  return Math.round(((end - start) / 3600000) * 100) / 100
}

function sanitizeAttachmentList(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    if (!item || typeof item !== 'object') return null
    const path = String(item.path || '').trim()
    if (!path) return null
    const size = Number(item.size)
    return {
      path,
      name: String(item.name || item.file_name || 'file'),
      mime_type: item.mime_type || item.type || null,
      size: Number.isFinite(size) ? size : null,
      bucket: item.bucket || 'work-order-assets',
      source: item.source === 'execution' ? 'execution' : (item.source || null),
    }
  }).filter(Boolean)
}

export function computeDurations(patch, existing = {}) {
  const next = { ...patch }
  const start = next.work_start_at ?? existing.work_start_at
  const end = next.work_end_at ?? existing.work_end_at
  if (start && end) {
    next.work_duration_hours = hoursBetween(start, end)
  }

  const bStart = next.breakdown_start_at ?? existing.breakdown_start_at
  const bEnd = next.breakdown_end_at ?? existing.breakdown_end_at
  if (bStart && bEnd) {
    next.breakdown_duration_hours = hoursBetween(bStart, bEnd)
  }

  const pStart = next.planned_start_at ?? existing.planned_start_at
  const pEnd = next.planned_end_at ?? existing.planned_end_at
  if (pStart && pEnd && next.planned_duration_hours == null && existing.planned_duration_hours == null) {
    next.planned_duration_hours = hoursBetween(pStart, pEnd)
  }

  return next
}

export function mapRequestTypeToSource(requestType) {
  if (requestType === 'user_self') return 'user_self_request'
  return 'approved_work_request'
}

/** User self work is the creator's own job, so they are the technician unless someone was chosen. */
export function assigneeIdsForUserSelfRequest(requestType, assigneeIds, creatorEmployeeId) {
  const explicit = [...new Set((Array.isArray(assigneeIds) ? assigneeIds : []).filter(Boolean))]
  if (explicit.length || requestType !== 'user_self') return explicit
  return creatorEmployeeId ? [creatorEmployeeId] : []
}

export async function loadWorkOrderTimeline(orgId, workOrderId) {
  const { data, error } = await supabaseAdmin
    .from('work_order_timeline')
    .select('id, event_type, message, actor_id, previous_status, new_status, remarks, metadata, created_at')
    .eq('work_order_id', workOrderId)
    .order('created_at', { ascending: true })

  if (error) throw error
  const rows = data || []
  const actorIds = [...new Set(rows.map((event) => event.actor_id).filter(Boolean))]
  const actorById = await loadTimelineActors(orgId, actorIds)
  return rows.map((event) => ({
    ...event,
    actor: event.actor_id ? (actorById.get(event.actor_id) || null) : null,
  }))
}

const UNRESTRICTED_LIFECYCLE_KEYS = new Set([
  'status',
  'updated_at',
  'verified_by',
  'verified_at',
  'closed_by',
  'closed_at',
  'planned_duration_hours',
  // Progress is gated separately (technician or supervisor).
  'progress_percent',
])

export async function updateWorkOrderLifecycle(orgId, profileId, workOrderId, body = {}, { actors } = {}) {
  const { data: existing, error } = await supabaseAdmin
    .from('manual_work_orders')
    .select('*')
    .eq('org_id', orgId)
    .eq('id', workOrderId)
    .maybeSingle()

  if (error) throw error
  if (!existing) {
    const err = new Error('Work order not found.')
    err.status = 404
    throw err
  }

  assertCanEditWorkOrderContent({
    status: existing.status,
    isOrgAdmin: Boolean(actors?.isOrgAdmin),
  })

  const nextStatus = body.status || existing.status
  if (nextStatus !== existing.status) {
    const { assertWorkOrderStatusChange } = await import('./orgStatusService.js')
    const { workOrderFormIdForSource } = await import('./workOrderForms.js')
    const { shouldSkipTechnicianAcceptance } = await import('./formSkips.js')
    const skipTechnicianAcceptance = await shouldSkipTechnicianAcceptance(
      orgId,
      workOrderFormIdForSource(existing.source_type),
    )
    await assertWorkOrderStatusChange(orgId, existing.status, nextStatus, { skipTechnicianAcceptance })
  }

  const fieldLimits = await getTextFieldLimitsMap(orgId)
  const actionRemarks = clipTrimmedToLimit(fieldLimits, 'remarks', body.remarks)
  const limitedTextKeys = new Set([
    'job_description',
    'root_cause',
    'action_taken',
    'lessons_learned',
    'execution_remarks',
    'verification_remarks',
  ])
  let patch = {}

  const scalarKeys = [
    'priority',
    'work_center',
    'special_instructions',
    'planned_start_at',
    'planned_end_at',
    'planned_duration_hours',
    'permit_required',
    'permit_number',
    'permit_issue_at',
    'permit_expiry_at',
    'work_start_at',
    'work_end_at',
    'vendor_expense',
    'vendor_currency',
    'labour_count',
    'breakdown_start_at',
    'breakdown_end_at',
    'job_description',
    'root_cause',
    'action_taken',
    'material_consumed',
    'special_tools_used',
    'safety_precautions',
    'dos_and_donts',
    'lessons_learned',
    'execution_remarks',
    'verification_remarks',
  ]

  // Day forms often send null work stamps when that day never set them.
  // Preserve existing WO rollup stamps instead of wiping them.
  const preserveIfEmpty = new Set(['work_start_at', 'work_end_at'])

  let companyCurrency = ''
  if (body.vendor_currency !== undefined) {
    const { data: orgRow, error: orgCurrencyError } = await supabaseAdmin
      .from('organizations')
      .select('currency')
      .eq('id', orgId)
      .maybeSingle()
    if (orgCurrencyError) throw orgCurrencyError
    companyCurrency = orgRow?.currency || ''
  }

  for (const key of scalarKeys) {
    if (body[key] === undefined) continue
    if (key === 'material_consumed') {
      patch[key] = clipMaterialConsumedValue(fieldLimits, body[key])
      continue
    }
    if (key === 'dos_and_donts') {
      patch[key] = clipDosDontsValue(fieldLimits, body[key])
      continue
    }
    if (key === 'vendor_currency') {
      patch[key] = resolveVendorCurrency(body[key], companyCurrency)
      continue
    }
    if (limitedTextKeys.has(key)) {
      patch[key] = body[key] == null ? null : clipTrimmedToLimit(fieldLimits, key, body[key])
      continue
    }
    if (
      preserveIfEmpty.has(key)
      && (body[key] == null || body[key] === '')
      && existing[key]
    ) {
      continue
    }
    patch[key] = body[key]
  }

  if (body.permit_types !== undefined || body.permit_details !== undefined) {
    const allowedTypes = await allowedPermitTypeValues(orgId, existing.source_type)
    const allowedSet = new Set(allowedTypes)
    const existingTypes = Array.isArray(existing.permit_types) ? existing.permit_types : []
    const nextTypes = body.permit_types !== undefined
      ? (Array.isArray(body.permit_types)
        ? body.permit_types.filter((t) => allowedSet.has(t))
        : [])
      : existingTypes
    const nextDetails = sanitizePermitDetails(
      body.permit_details !== undefined ? body.permit_details : existing.permit_details,
      nextTypes,
    ).filter((row) => nextTypes.includes(row.type))

    // Keep a detail shell for every selected type
    const detailByType = new Map(nextDetails.map((row) => [row.type, row]))
    const syncedDetails = nextTypes.map((type) => detailByType.get(type) || {
      type,
      number: '',
      issue_at: null,
      expiry_at: null,
    })

    patch.permit_types = nextTypes
    patch.permit_details = syncedDetails

    const primary = syncedDetails[0]
    patch.permit_number = primary?.number || null
    patch.permit_issue_at = primary?.issue_at || null
    patch.permit_expiry_at = primary?.expiry_at || null
  }

  if (body.permit_attachments !== undefined && Array.isArray(body.permit_attachments)) {
    patch.permit_attachments = sanitizeAttachmentList(body.permit_attachments)
  }

  if (body.execution_attachments !== undefined && Array.isArray(body.execution_attachments)) {
    const requestFiles = sanitizeAttachmentList(existing.attachments)
      .filter((file) => file.source !== 'execution')
    const executionFiles = sanitizeAttachmentList(body.execution_attachments)
      .map((file) => ({ ...file, source: 'execution' }))
    patch.attachments = [...requestFiles, ...executionFiles]
  }

  if (body.vendor_id !== undefined) patch.vendor_id = body.vendor_id || null

  if (body.checklist_values !== undefined && body.checklist_values && typeof body.checklist_values === 'object') {
    const incoming = body.checklist_values
    const hasAnswers = Object.values(incoming).some((value) => {
      if (value === true) return true
      if (value == null) return false
      return String(value).trim() !== ''
    })
    const existingAnswers = existing.checklist_values && typeof existing.checklist_values === 'object'
      ? existing.checklist_values
      : {}
    const existingHasAnswers = Object.values(existingAnswers).some((value) => {
      if (value === true) return true
      if (value == null) return false
      return String(value).trim() !== ''
    })
    // Day forms may send {} when that day never answered the checklist — keep WO answers.
    if (hasAnswers || !existingHasAnswers) {
      patch.checklist_values = incoming
    }
  }

  if (body.progress_percent !== undefined) {
    const n = Number(body.progress_percent)
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      const err = new Error('Progress must be a whole number from 0 to 100.')
      err.status = 400
      throw err
    }
    if (actors && !canEditWorkOrderStatusProgressRemarks(actors)) {
      const err = new Error(
        'Only an assigned technician or the Order-To department head can update progress.',
      )
      err.status = 403
      throw err
    }
    patch.progress_percent = n
  }

  patch = computeDurations(patch, existing)

  if (body.process_extras && typeof body.process_extras === 'object') {
    const { loadRuntimeFormLayout } = await import('./orgFormLayouts.js')
    const {
      validateLayoutNumberMaxBounds,
      gateBreakdownLayout,
    } = await import('../shared/workOrderReliabilityFields.js')
    const formId = workOrderFormIdForSource(existing.source_type)
    const layout = gateBreakdownLayout(
      await loadRuntimeFormLayout(orgId, formId),
      Boolean(patch.is_breakdown != null ? patch.is_breakdown : existing.is_breakdown),
    )
    const reliabilityError = validateLayoutNumberMaxBounds({
      layout,
      values: body.process_extras,
      breakdownStartAt: patch.breakdown_start_at ?? existing.breakdown_start_at,
      breakdownEndAt: patch.breakdown_end_at ?? existing.breakdown_end_at,
      breakdownDurationHours: patch.breakdown_duration_hours ?? existing.breakdown_duration_hours,
    })
    if (reliabilityError) {
      const err = new Error(reliabilityError)
      err.status = 400
      throw err
    }
  }

  if (actors) {
    if (nextStatus !== existing.status && !canChangeWorkOrderStatus(actors, nextStatus)) {
      const err = new Error(
        'Only an assigned technician or the Order-To department head can change this work order status.',
      )
      err.status = 403
      throw err
    }

    const { loadRuntimeFormLayout } = await import('./orgFormLayouts.js')
    const formId = workOrderFormIdForSource(existing.source_type)
    const layout = await loadRuntimeFormLayout(orgId, formId)
    const reserved = []
    for (const key of Object.keys(patch)) {
      if (UNRESTRICTED_LIFECYCLE_KEYS.has(key)) continue
      const filledBy = filledByForNativeKey(layout, key)
      if (canEditFilledBy(filledBy, actors)) continue
      const previous = existing[key]
      if (JSON.stringify(previous ?? null) === JSON.stringify(patch[key] ?? null)) {
        delete patch[key]
        continue
      }
      reserved.push(key)
    }
    if (reserved.length) {
      const onlyProgress = reserved.length === 1 && reserved[0] === 'progress_percent'
      const err = new Error(onlyProgress
        ? 'Only an assigned technician or the Order-To department head can update progress.'
        : 'Only the assigned technician can edit technician sections on this work order.')
      err.status = 403
      throw err
    }
  }

  if (nextStatus !== existing.status) {
    if (['started', 'in_progress'].includes(nextStatus) && existing.status !== 'started') {
      validatePermitForStart({ ...existing, ...patch })
    }
    if (nextStatus === 'completed') {
      const {
        shouldSnapshotLifecycleDay,
        upsertWorkOrderDaySnapshot,
        buildFieldSnapshotFromLifecycle,
        listWorkOrderDailyLogs,
      } = await import('./workOrderDailyLogService.js')
      // Persist today's execution fields before leaving an active status (complete skips post-update snapshot).
      if (shouldSnapshotLifecycleDay(existing.status)) {
        try {
          await upsertWorkOrderDaySnapshot(orgId, profileId, workOrderId, {
            timeZone: body.time_zone || body.timeZone,
            snapshot: buildFieldSnapshotFromLifecycle(
              { ...body, ...patch, status: existing.status },
              { ...existing, ...patch },
              body.process_extras || {},
            ),
            body: { ...body, ...patch, status: existing.status },
            existing: { ...existing, ...patch, status: existing.status },
          })
          const { logs } = await listWorkOrderDailyLogs(orgId, workOrderId)
          const withStart = logs
            .map((row) => row.started_at || row.field_snapshot?.work_start_at)
            .filter(Boolean)
            .sort()
          const withEnd = logs
            .map((row) => row.ended_at || row.field_snapshot?.work_end_at)
            .filter(Boolean)
            .sort()
          if (!patch.work_start_at && !existing.work_start_at && withStart.length) {
            patch.work_start_at = withStart[0]
          }
          if (!patch.work_end_at && !existing.work_end_at && withEnd.length) {
            patch.work_end_at = withEnd[withEnd.length - 1]
          }
        } catch (err) {
          if (err?.status && err.status >= 400 && err.status < 500) throw err
          console.error('Failed to snapshot day before complete:', err.message)
        }
      }

      const { workOrderFormIdForSource, layoutForStages } = await import('./workOrderForms.js')
      const { loadRuntimeFormLayout, listFormFieldValues } = await import('./orgFormLayouts.js')
      const {
        validateBreakdownReliabilityHoursRequired,
        gateBreakdownLayout,
      } = await import('../shared/workOrderReliabilityFields.js')
      const formId = workOrderFormIdForSource(existing.source_type)
      const isBreakdown = Boolean(
        (patch.is_breakdown != null ? patch.is_breakdown : existing.is_breakdown),
      )
      // Breakdown times and hours only apply to Breakdown job natures.
      const layout = gateBreakdownLayout(
        layoutForStages(await loadRuntimeFormLayout(orgId, formId), ['execution', 'closeout'], { includeUnstaged: false }),
        isBreakdown,
      )
      validateCompletionFields({ ...existing, ...patch, status: nextStatus }, layout)

      if (isBreakdown && ['completed', 'verified', 'closed'].includes(nextStatus)) {
        const storedExtras = await listFormFieldValues(orgId, formId, workOrderId)
        const extras = {
          ...storedExtras,
          ...(body.process_extras && typeof body.process_extras === 'object' ? body.process_extras : {}),
        }
        const reliabilityRequiredError = validateBreakdownReliabilityHoursRequired({
          isBreakdown: true,
          status: nextStatus,
          values: extras,
          requireBreakdownTimes: true,
          breakdownStartAt: patch.breakdown_start_at ?? existing.breakdown_start_at,
          breakdownEndAt: patch.breakdown_end_at ?? existing.breakdown_end_at,
        })
        if (reliabilityRequiredError) {
          const err = new Error(reliabilityRequiredError)
          err.status = 400
          throw err
        }
      }
    }
    if (nextStatus === 'verified') {
      patch.verified_by = profileId
      patch.verified_at = new Date().toISOString()
    }
    if (nextStatus === 'closed') {
      patch.closed_by = profileId
      patch.closed_at = new Date().toISOString()
    }
    patch.status = nextStatus
  }

  let transitionStatuses = []
  if (
    nextStatus
    && !Object.prototype.hasOwnProperty.call(WORK_ORDER_PROGRESS_BY_STATUS, nextStatus)
  ) {
    const { listOrgStatuses } = await import('./orgStatusService.js')
    transitionStatuses = await listOrgStatuses(orgId, 'work_order', { includeInactive: true })
  }
  const transitionProgress = lifecycleProgressPatchForTransition({
    previousStatus: existing.status,
    nextStatus,
    existingProgressPercent: existing.progress_percent,
    explicitProgressPercent: body.progress_percent,
    statuses: transitionStatuses,
  })
  if (transitionProgress !== undefined) {
    patch.progress_percent = transitionProgress
  }

  const now = new Date().toISOString()
  patch.updated_at = now

  let { data: updated, error: updateError } = await supabaseAdmin
    .from('manual_work_orders')
    .update(patch)
    .eq('id', workOrderId)
    .eq('org_id', orgId)
    .select('*')
    .single()

  if (updateError) {
    const message = updateError.message || ''
    const missingProgressColumn = /progress_percent/i.test(message)
      && /schema cache|does not exist|column/i.test(message)
    if (missingProgressColumn && body.progress_percent === undefined && 'progress_percent' in patch) {
      const fallbackPatch = { ...patch }
      delete fallbackPatch.progress_percent
      const retry = await supabaseAdmin
        .from('manual_work_orders')
        .update(fallbackPatch)
        .eq('id', workOrderId)
        .eq('org_id', orgId)
        .select('*')
        .single()
      updated = retry.data
      updateError = retry.error
    } else if (missingProgressColumn) {
      const err = new Error('Apply supabase-patches/111-work-order-manual-progress.sql, then try again.')
      err.status = 503
      throw err
    }
    if (updateError) throw updateError
  }

  if (nextStatus !== existing.status) {
    const label = nextStatus.replace(/_/g, ' ')
    const message = actionRemarks
      || `Work order status updated to ${label}.`
    await addWorkOrderTimelineEvent(
      orgId,
      workOrderId,
      `status_${nextStatus}`,
      message,
      profileId,
      {
        previousStatus: existing.status,
        newStatus: nextStatus,
        remarks: actionRemarks,
      },
    )
    await addWorkOrderAuditEntry(
      orgId,
      workOrderId,
      profileId,
      'status_change',
      {
        previousStatus: existing.status,
        newStatus: nextStatus,
        remarks: actionRemarks,
      },
    )
    await syncWorkRequestFromWorkOrder(
      orgId,
      updated,
      `wo_${nextStatus}`,
      `Linked work order ${updated.wo_number || ''} — ${message}`.trim(),
      profileId,
    )

    try {
      await notifyWorkOrderParties(orgId, updated, {
        title: 'Work order update',
        body: `${updated.wo_number || 'Work order'}: ${label}`,
        data: {
          work_order_id: updated.id,
          type: 'work_order_status',
          status: nextStatus,
          actor_id: profileId,
          message: actionRemarks,
        },
        url: '/',
      }, { actorId: profileId })
    } catch {
      // non-blocking
    }

    if (nextStatus === 'closed' && updated.source_type === 'preventive_maintenance' && updated.pm_plan_id) {
      try {
        const { advancePlanAfterWorkOrderClose } = await import('./pmService.js')
        await advancePlanAfterWorkOrderClose(orgId, updated)
      } catch (err) {
        console.error('Failed to advance PM next due date:', err.message)
      }
    }
  } else if (Object.keys(patch).length > 1) {
    const onlyProgress = body.progress_percent !== undefined
      && Object.prototype.hasOwnProperty.call(patch, 'progress_percent')
      && Object.keys(patch).every((key) => (
        key === 'updated_at'
        || key === 'progress_percent'
        || key === 'planned_duration_hours'
        || key === 'work_duration_hours'
        || key === 'breakdown_duration_hours'
      ))
    await addWorkOrderTimelineEvent(
      orgId,
      workOrderId,
      onlyProgress ? 'progress_updated' : 'details_updated',
      onlyProgress
        ? `Progress updated to ${patch.progress_percent}%.`
        : (actionRemarks || 'Work order details updated.'),
      profileId,
      onlyProgress
        ? { remarks: actionRemarks, metadata: { progress_percent: patch.progress_percent } }
        : { remarks: actionRemarks },
    )
  }

  try {
    const {
      shouldSnapshotLifecycleDay,
      upsertWorkOrderDaySnapshot,
      buildFieldSnapshotFromLifecycle,
    } = await import('./workOrderDailyLogService.js')
    if (shouldSnapshotLifecycleDay(updated.status)) {
      const onlyProgress = Object.prototype.hasOwnProperty.call(patch, 'progress_percent')
        && Object.keys(patch).every((key) => (
          key === 'updated_at'
          || key === 'progress_percent'
          || key === 'status'
          || key === 'planned_duration_hours'
          || key === 'work_duration_hours'
          || key === 'breakdown_duration_hours'
        ))
      if (!onlyProgress) {
        await upsertWorkOrderDaySnapshot(orgId, profileId, workOrderId, {
          timeZone: body.time_zone || body.timeZone,
          snapshot: buildFieldSnapshotFromLifecycle(
            { ...body, ...patch },
            updated,
            body.process_extras || {},
          ),
          body: { ...body, status: updated.status },
          existing: updated,
        })
      }
    }
  } catch (err) {
    if (err?.status && err.status >= 400 && err.status < 500) throw err
    console.error('Failed to upsert work order day snapshot:', err.message)
  }

  return updated
}

/** PM scheduled work orders use SCWO-…; rewrite legacy WO-… for display. */
export function displayWorkOrderNumber(row) {
  const raw = row?.wo_number
  if (!raw) return String(row?.id || '').slice(0, 8).toUpperCase()
  if (isScheduledWorkOrder(row) && /^WO-/i.test(raw)) {
    return `SCWO-${String(raw).slice(3)}`
  }
  return raw
}
