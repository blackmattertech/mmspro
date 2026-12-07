import { AsyncLocalStorage } from 'node:async_hooks'
import { supabaseAdmin } from '../services/supabase.js'
import { cumulativeFromOffset } from '../shared/meterCycle.js'
import { plainTextFromRich } from './richText.js'
import { sanitizeDailyLogMaterials, rollupMaterialsFromLogs } from './workOrderDailyLogService.js'
import { displayWorkOrderNumber } from './workOrderService.js'
import { resolveLivePlanStatus } from './pmSchedule.js'
import { resolveReportLocationFilter } from './orgPermissions.js'
import { listOrgStatuses } from './orgStatusService.js'
import { resolveJobNatureChoiceList } from './formFieldMasters.js'
import { loadTimelineActors } from './timelineActors.js'
import { attachFormFieldValueMaps, loadOrgCatalogFields } from './orgFormLayouts.js'
import {
  agingDays,
  columnsForReport,
  defaultDateRange,
  getReportCatalog,
  hoursWorked,
  isoDate,
  isWorkOrderOverdue,
  ORDER_TYPE_OPTIONS,
  previousEqualRange,
  REPORT_PRIORITY_OPTIONS,
  UNIFIED_REPORT_KEY,
  WORK_REQUEST_REPORT_KEY,
  WO_IN_PROGRESS_STATUSES,
  WO_OPEN_STATUSES,
  WO_TERMINAL_STATUSES,
  workOrderDueAt,
} from './reportConstants.js'
import {
  catalogColumnDefsForOrg,
  catalogParentFields,
  enrichRowsWithCatalogParents,
  matchesCatalogFilters,
  parseCatalogFilters,
  stripPrivateReportKeys,
} from './reportCatalogEnrichment.js'
import { resolveProgressPercent } from './statusProgress.js'
import { preparePdfLogo } from './pdfLogo.js'
import { tallyStatusCounts } from './statusCounts.js'
import {
  approvalStatusBucket,
  approvalTrendByDay,
  buildWrApprovalKpis,
  buildWrSummaryKpis,
  chartCountsByKey as wrChartCountsByKey,
  isConvertedRow,
} from './wrPrebuiltReportMetrics.js'
import {
  agingBucketForDays,
  agingDaysFrom,
  buildWoBacklogKpis,
  buildWoBreakdownKpis,
  buildWoCompletionKpis,
  buildWoSummaryKpis,
  chartCountsByKey as woChartCountsByKey,
  classifyCompletion,
  completionTimestamp,
  dueTimestamp,
  isBacklogPhase,
  phaseForStatus,
  trendByDay,
} from './woPrebuiltReportMetrics.js'
import {
  buildPmComplianceKpis,
  buildPmScheduleKpis,
  buildPmVsBreakdownKpis,
  chartCountsByKey as pmChartCountsByKey,
  classifyPmCompliance,
  classifyPmScheduleBucket,
  complianceLabel,
  completionTimestamp as pmCompletionTimestamp,
  dayInRange as pmDayInRange,
  departmentComplianceRates,
  formatPmFrequency,
  nextDueMeterReading,
  scheduleTypeLabel,
  trendByMonth,
  unpackPmScheduleMeta,
} from './pmPrebuiltReportMetrics.js'
import {
  buildAssetCostKpis,
  buildAssetHistoryKpis,
  buildAssetRegisterKpis,
  chartCountsByKey as assetChartCountsByKey,
  expenseByAsset,
  expenseByDepartment,
  sumByMonth as assetSumByMonth,
  trendByMonth as assetTrendByMonth,
} from './assetPrebuiltReportMetrics.js'
import {
  buildTechnicianWorkloadKpis,
  statusDistributionFromUniqueWos,
  tallyTechnicianWorkload,
  workloadBars,
} from './workforcePrebuiltReportMetrics.js'
import {
  buildTaskSummaryKpis,
  chartCountsByKey as taskChartCountsByKey,
  classifyTaskBucket,
  isTaskOverdue,
  taskTypeLabel,
} from './taskPrebuiltReportMetrics.js'
import {
  buildWarrantyExpiryKpis,
  chartCountsByKey as warrantyChartCountsByKey,
  classifyWarrantyCoverage,
  coverageLabel,
  formatRemainingDays,
  matchesExpiryPeriodFilter,
  remainingDaysUntil,
  upcomingExpiryByMonth,
  EXPIRY_PERIOD_LABELS,
} from './warrantyPrebuiltReportMetrics.js'
import {
  buildVendorActivityKpis,
  expenseBarsByVendor,
  tallyVendorActivity,
  workOrdersByVendorBars,
} from './vendorPrebuiltReportMetrics.js'
import {
  buildSupportTicketSummaryKpis,
  chartCountsByKey as supportChartCountsByKey,
  evaluateTicketSla,
  isTicketOverdue,
  priorityLabel as supportPriorityLabel,
  resolutionTimeLabel,
  slaPerformanceChart,
  slaStatusLabel,
  statusLabel as supportStatusLabel,
} from './supportPrebuiltReportMetrics.js'
import {
  ACTIVE_TICKET_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '../shared/supportTickets.js'
import { resolveVendorCurrency } from '../shared/currencies.js'
import { getStatusFilterModule } from './statusPhaseMapService.js'
import { formatCalendarDate, formatDisplayDateTime } from './displayDate.js'
import { plainTextFromRich } from './richText.js'

const LOG_SELECT = 'id, org_id, work_order_id, log_date, started_at, ended_at, day_status, work_done, remarks, labour_count, materials, field_snapshot, updated_at'
const WO_SELECT = [
  'id',
  'wo_number',
  'short_description',
  'problem_description',
  'status',
  'priority',
  'source_type',
  'assigned_location_id',
  'assigned_department_id',
  'equipment_id',
  'work_request_id',
  'requester_id',
  'created_by',
  'pm_plan_id',
  'planned_start_at',
  'planned_end_at',
  'scheduled_at',
  'work_start_at',
  'work_end_at',
  'created_at',
  'updated_at',
  'work_center',
  'labour_count',
  'vendor_expense',
  'breakdown_duration_hours',
  'progress_percent',
  'breakdown_start_at',
  'breakdown_end_at',
  'permit_required',
  'permit_types',
  'permit_details',
  'permit_number',
  'permit_issue_at',
  'permit_expiry_at',
  'job_description',
  'root_cause',
  'action_taken',
  'material_consumed',
  'special_tools_used',
  'safety_precautions',
  'dos_and_donts',
  'lessons_learned',
  'execution_remarks',
].join(', ')

function httpError(message, status = 400) {
  const err = new Error(message)
  err.status = status
  return err
}

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10
}

function inPeriod(iso, dateFrom, dateTo) {
  if (!iso) return false
  const day = String(iso).slice(0, 10)
  return day >= dateFrom && day <= dateTo
}

function formatMaterialsCell(raw) {
  return sanitizeDailyLogMaterials(raw)
    .map((row) => {
      const name = [row.code, row.description].filter(Boolean).join(' — ')
      const qty = [row.qty, row.uom].filter(Boolean).join(' ')
      return [name, qty].filter(Boolean).join(' ')
    })
    .join('; ')
}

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

function parseJsonValue(raw) {
  if (raw == null || raw === '') return null
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function formatDosDonts(raw) {
  const parsed = parseJsonValue(raw)
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const dos = plainTextFromRich(parsed.dos)
    const donts = plainTextFromRich(parsed.donts || parsed.dont)
    return [dos && `Do: ${dos}`, donts && `Don't: ${donts}`].filter(Boolean).join('\n')
  }
  return plainTextFromRich(raw)
}

function formatPermitType(row) {
  const details = Array.isArray(row.permit_details) ? row.permit_details : []
  const types = Array.isArray(row.permit_types) ? row.permit_types : []
  const type = details[0]?.type || types[0] || ''
  if (!type) return ''
  return PERMIT_LABELS[type] || String(type).replace(/_/g, ' ')
}

function permitField(row, key) {
  const details = Array.isArray(row.permit_details) ? row.permit_details : []
  const primary = details[0] || {}
  if (key === 'number') return primary.number || row.permit_number || ''
  if (key === 'issue_at') return primary.issue_at || row.permit_issue_at || ''
  if (key === 'expiry_at') return primary.expiry_at || row.permit_expiry_at || ''
  return ''
}

function parseMaterialList(raw) {
  if (Array.isArray(raw)) return raw
  const parsed = parseJsonValue(raw)
  return Array.isArray(parsed) ? parsed : []
}

function materialQtyTotal(raw) {
  return sanitizeDailyLogMaterials(raw).reduce((sum, row) => {
    const qty = Number(row.qty)
    return sum + (Number.isFinite(qty) ? qty : 0)
  }, 0)
}

function matchesSearch(haystack, search) {
  if (!search) return true
  return plainTextFromRich(haystack).toLowerCase().includes(search)
}

/** Interactive UI reports use a lower cap; export/PDF paths set for_export. */
const reportFetchContext = new AsyncLocalStorage()
const REPORT_UI_MAX_ROWS = 500
const REPORT_EXPORT_MAX_ROWS = 10000

async function fetchAllPages(buildQuery, { pageSize = 1000, maxRows } = {}) {
  const capped = maxRows
    ?? reportFetchContext.getStore()?.maxRows
    ?? REPORT_UI_MAX_ROWS
  const rows = []
  let from = 0
  while (from < capped) {
    const to = Math.min(from + pageSize - 1, capped - 1)
    const { data, error } = await buildQuery().range(from, to)
    if (error) throw error
    const chunk = data || []
    rows.push(...chunk)
    if (chunk.length < pageSize) break
    from += pageSize
  }
  return rows
}

async function fetchByIds(table, select, ids) {
  const map = new Map()
  const unique = [...new Set((ids || []).filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from(table)
      .select(select)
      .in('id', chunk)
    if (error) throw error
    for (const row of data || []) map.set(row.id, row)
  }
  return map
}

async function loadAssigneesByWorkOrder(orgId, workOrderIds) {
  const map = new Map()
  const unique = [...new Set((workOrderIds || []).filter(Boolean))]
  if (!unique.length) return map

  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('manual_work_order_assignees')
      .select('work_order_id, employee_id, org_employees(id, name)')
      .eq('org_id', orgId)
      .in('work_order_id', chunk)
    if (error) throw error
    for (const row of data || []) {
      const name = row.org_employees?.name
      const id = row.org_employees?.id || row.employee_id
      if (!name && !id) continue
      if (!map.has(row.work_order_id)) map.set(row.work_order_id, [])
      map.get(row.work_order_id).push({ id, name: name || '' })
    }
  }
  return map
}

async function loadOrgName(orgId) {
  const { data, error } = await supabaseAdmin
    .from('organizations')
    .select('name')
    .eq('id', orgId)
    .maybeSingle()
  if (error) throw error
  return data?.name || 'Organization'
}

/** PDFKit accepts PNG/JPEG/GIF buffers — reject anything else before doc.image. */
function isPdfSafeImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return true
  return false
}

async function withTimeout(promise, ms, label) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function loadOrgLetterhead(orgId) {
  const { data, error } = await supabaseAdmin
    .from('organizations')
    .select('name, email, phone, website, address_line1, address_line2, city, state, postal_code, country, logo_url')
    .eq('id', orgId)
    .maybeSingle()
  if (error) throw error
  const address = [
    data?.address_line1,
    data?.address_line2,
    [data?.city, data?.state].filter(Boolean).join(' - '),
    data?.postal_code,
    data?.country,
  ].filter((part) => String(part || '').trim()).join(', ')
  let logo = null
  if (data?.logo_url) {
    try {
      const downloaded = await withTimeout(
        supabaseAdmin.storage.from('org-assets').download(data.logo_url),
        5000,
        'org logo download',
      )
      if (!downloaded.error && downloaded.data) {
        const raw = downloaded.data
        if (Buffer.isBuffer(raw)) logo = raw
        else if (typeof raw.arrayBuffer === 'function') logo = Buffer.from(await raw.arrayBuffer())
        else logo = Buffer.from(raw)
        if (!logo.length || !isPdfSafeImageBuffer(logo)) {
          logo = null
        } else {
          logo = await preparePdfLogo(logo)
        }
      }
    } catch {
      logo = null
    }
  }
  return {
    name: data?.name || 'Organization',
    address,
    email: data?.email || '',
    phone: data?.phone || '',
    website: data?.website || '',
    logo,
  }
}

async function loadLocations(orgId, locationId) {
  let query = supabaseAdmin
    .from('org_locations')
    .select('id, name, is_active')
    .eq('org_id', orgId)
    .order('name')
  if (locationId) query = query.eq('id', locationId)
  const { data, error } = await query
  if (error) throw error
  return data || []
}

function blankToNull(value) {
  const text = String(value ?? '').trim()
  if (!text || text === '0' || text === 'all') return null
  return text
}

function resolveFilters(session, query = {}) {
  const defaults = defaultDateRange()
  const dateFrom = isoDate(query.date_from) || defaults.date_from
  const dateTo = isoDate(query.date_to) || defaults.date_to
  if (dateFrom > dateTo) throw httpError('date_from must be on or before date_to')
  const locationId = resolveReportLocationFilter(
    session,
    blankToNull(query.facility_id) || query.location_id || null,
  )
  const search = String(query.search || '').trim().toLowerCase()
  return {
    dateFrom,
    dateTo,
    locationId,
    search,
    orderType: blankToNull(query.order_type),
    orderFromId: blankToNull(query.order_from || query.department_id),
    orderToId: blankToNull(query.order_to),
    equipmentId: blankToNull(query.equipment_id),
    catalogFilters: parseCatalogFilters(query.catalog_filters),
    priority: blankToNull(query.priority),
    status: blankToNull(query.status || query.job_status),
    executionStatus: blankToNull(query.execution_status),
    requestType: blankToNull(query.request_type),
    isBreakdown: blankToNull(query.is_breakdown || query.breakdown),
    conversionStatus: blankToNull(query.conversion_status),
    approvedBy: blankToNull(query.approved_by || query.approver),
    jobNature: blankToNull(query.job_nature),
    createdBy: blankToNull(query.created_by),
    reportedBy: blankToNull(query.reported_by || query.requester),
    assignedTo: blankToNull(query.assigned_to),
    dateBasis: blankToNull(query.date_basis) || 'created',
    areaId: blankToNull(query.area_id),
    workCenter: blankToNull(query.work_center),
    agingBucket: blankToNull(query.aging_bucket),
    completionClassification: blankToNull(query.completion_classification),
    sourceType: blankToNull(query.source_type || query.work_order_source),
    activityTypeId: blankToNull(query.activity_type_id),
    scheduleType: blankToNull(query.schedule_type),
    pmPlanId: blankToNull(query.pm_plan_id),
    complianceStatus: blankToNull(query.compliance_status),
    meterRequired: blankToNull(query.meter_required || query.reading_required),
    assetActive: blankToNull(query.asset_active || query.is_active),
    vendorId: blankToNull(query.vendor_id),
    categoryId: blankToNull(query.category_id),
    taskType: blankToNull(query.task_type),
    overdueStatus: blankToNull(query.overdue_status),
    warrantyStatus: blankToNull(query.warranty_status),
    expiryPeriod: blankToNull(query.expiry_period),
    vendorActive: blankToNull(query.vendor_active || query.vendor_status),
    slaStatus: blankToNull(query.sla_status),
    resolutionStatus: blankToNull(query.resolution_status),
    category: blankToNull(query.category || query.category_name),
    assigneeName: blankToNull(query.assignee_name || query.assigned_name),
  }
}

async function loadWorkOrders(orgId, { locationId, statuses, excludeStatuses, dateFrom, dateTo } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_SELECT)
      .eq('org_id', orgId)
    if (locationId) query = query.eq('assigned_location_id', locationId)
    if (statuses?.length) query = query.in('status', statuses)
    if (excludeStatuses?.length) query = query.not('status', 'in', `(${excludeStatuses.join(',')})`)
    if (dateFrom) query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`)
    if (dateTo) query = query.lte('created_at', `${dateTo}T23:59:59.999Z`)
    return query.order('created_at', { ascending: false })
  })
}

async function loadDailyLogs(orgId, { dateFrom, dateTo, dayStatus } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('work_order_daily_logs')
      .select(LOG_SELECT)
      .eq('org_id', orgId)
      .gte('log_date', dateFrom)
      .lte('log_date', dateTo)
    if (dayStatus) query = query.eq('day_status', dayStatus)
    return query.order('log_date', { ascending: false })
  })
}

async function enrichWorkOrders(orgId, workOrders) {
  const wrIds = workOrders.map((row) => row.work_request_id)
  const eqIds = workOrders.map((row) => row.equipment_id)
  const locIds = workOrders.map((row) => row.assigned_location_id)
  const deptIds = workOrders.map((row) => row.assigned_department_id)
  const planIds = workOrders.map((row) => row.pm_plan_id)
  const woIds = workOrders.map((row) => row.id)

  const [wrMap, eqMap, locMap, deptMap, planMap, assigneeMap] = await Promise.all([
    fetchByIds('work_requests', 'id, short_description', wrIds),
    fetchByIds('equipment', 'id, name, code', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('pm_plans', 'id, plan_number, name', planIds),
    loadAssigneesByWorkOrder(orgId, woIds),
  ])

  return workOrders.map((row) => {
    const equipment = eqMap.get(row.equipment_id)
    return {
      ...row,
      wo_number: displayWorkOrderNumber(row),
      short_description:
        wrMap.get(row.work_request_id)?.short_description
        || row.short_description
        || row.problem_description
        || '',
      plant: locMap.get(row.assigned_location_id)?.name || '',
      department: deptMap.get(row.assigned_department_id)?.name || '',
      equipment: equipment ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name) : '',
      assignees: (assigneeMap.get(row.id) || []).map((item) => item.name).filter(Boolean).join(', '),
      assignee_ids: (assigneeMap.get(row.id) || []).map((item) => item.id).filter(Boolean),
      pm_plan_number: planMap.get(row.pm_plan_id)?.plan_number || '',
    }
  })
}

function formatDosDontsCell(value) {
  if (value == null || value === '') return ''
  if (typeof value === 'string') return formatDosDonts(value)
  if (typeof value !== 'object') return plainTextFromRich(value)
  const dos = Array.isArray(value.dos)
    ? value.dos.map((item) => plainTextFromRich(item)).filter(Boolean).join('; ')
    : plainTextFromRich(value.dos)
  const donts = Array.isArray(value.donts)
    ? value.donts.map((item) => plainTextFromRich(item)).filter(Boolean).join('; ')
    : plainTextFromRich(value.donts)
  return [dos && `Do's: ${dos}`, donts && `Don'ts: ${donts}`].filter(Boolean).join(' | ')
}

function logRowFrom(log, workOrder, now) {
  const hours = hoursWorked(log.started_at, log.ended_at, now)
  const snap = log.field_snapshot && typeof log.field_snapshot === 'object'
    ? log.field_snapshot
    : {}
  const materialRows = Array.isArray(snap.material_rows) && snap.material_rows.length
    ? snap.material_rows
    : log.materials
  const labour = snap.labour_count != null && snap.labour_count !== ''
    ? Number(snap.labour_count) || 0
    : Number(log.labour_count) || 0
  const workDone = plainTextFromRich(snap.work_done || log.work_done || '')
  const remarks = plainTextFromRich(
    snap.execution_remarks || snap.remarks || log.remarks || '',
  )
  return {
    id: log.id,
    log_date: log.log_date,
    day_status: log.day_status,
    wo_number: workOrder?.wo_number || '',
    short_description: plainTextFromRich(workOrder?.short_description || ''),
    plant: workOrder?.plant || '',
    equipment: workOrder?.equipment || '',
    assignees: workOrder?.assignees || '',
    started_at: log.started_at,
    ended_at: log.ended_at,
    updated_at: log.updated_at || null,
    hours,
    labour,
    materials: formatMaterialsCell(materialRows),
    work_done: workDone,
    job_description: plainTextFromRich(snap.job_description),
    root_cause: plainTextFromRich(snap.root_cause),
    action_taken: plainTextFromRich(snap.action_taken),
    special_tools_used: plainTextFromRich(snap.special_tools_used),
    safety_precautions: plainTextFromRich(snap.safety_precautions),
    dos_and_donts: formatDosDontsCell(snap.dos_and_donts),
    lessons_learned: plainTextFromRich(snap.lessons_learned),
    execution_remarks: plainTextFromRich(snap.execution_remarks),
    remarks,
    wo_status: workOrder?.status || '',
    priority: workOrder?.priority || '',
    _material_qty: materialQtyTotal(materialRows),
  }
}

function logMatchesSearch(row, search) {
  if (!search) return true
  return [
    row.log_date,
    row.day_status,
    row.wo_number,
    row.short_description,
    row.plant,
    row.equipment,
    row.assignees,
    row.work_done,
    row.job_description,
    row.root_cause,
    row.action_taken,
    row.special_tools_used,
    row.safety_precautions,
    row.dos_and_donts,
    row.lessons_learned,
    row.execution_remarks,
    row.remarks,
    row.wo_status,
    row.priority,
    row.materials,
  ].some((value) => matchesSearch(value, search))
}

async function buildLogReport(orgId, catalog, filters, now) {
  const logs = await loadDailyLogs(orgId, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    dayStatus: catalog.dayStatus,
  })
  const woIds = [...new Set(logs.map((row) => row.work_order_id).filter(Boolean))]
  const workOrderMap = await fetchByIds('manual_work_orders', WO_SELECT, woIds)
  const workOrders = [...workOrderMap.values()]

  const scoped = filters.locationId
    ? workOrders.filter((row) => row.assigned_location_id === filters.locationId)
    : workOrders
  const allowedIds = new Set(scoped.map((row) => row.id))
  const enriched = await enrichWorkOrders(orgId, scoped)
  const byId = new Map(enriched.map((row) => [row.id, row]))

  const rows = logs
    .filter((log) => allowedIds.has(log.work_order_id))
    .map((log) => logRowFrom(log, byId.get(log.work_order_id), now))
    .filter((row) => logMatchesSearch(row, filters.search))

  const hours = round1(rows.reduce((sum, row) => sum + (Number(row.hours) || 0), 0))
  const labour = rows.reduce((sum, row) => sum + (Number(row.labour) || 0), 0)
  const materialQty = round1(rows.reduce((sum, row) => sum + (Number(row._material_qty) || 0), 0))
  const openDays = rows.filter((row) => row.day_status === 'open').length
  const closedDays = rows.filter((row) => row.day_status === 'closed').length

  const kpis = catalog.dayStatus === 'open'
    ? [
        { key: 'open_logs', label: 'Open logs', value: rows.length },
        { key: 'hours', label: 'Hours open', value: hours },
        { key: 'labour', label: 'Labour', value: labour },
        { key: 'material_qty', label: 'Material qty', value: materialQty },
      ]
    : catalog.dayStatus === 'closed'
      ? [
          { key: 'closed_logs', label: 'Closed days', value: rows.length },
          { key: 'hours', label: 'Hours worked', value: hours },
          { key: 'labour', label: 'Labour', value: labour },
          { key: 'material_qty', label: 'Material qty', value: materialQty },
        ]
      : [
          { key: 'hours', label: 'Hours worked', value: hours },
          { key: 'labour', label: 'Labour', value: labour },
          { key: 'material_qty', label: 'Material qty', value: materialQty },
          { key: 'open_days', label: 'Open days', value: openDays },
          { key: 'closed_days', label: 'Closed days', value: closedDays },
        ]

  return {
    rows: rows.map(({ _material_qty, ...row }) => row),
    kpis,
    status_counts: tallyStatusCounts(rows, (row) => row.wo_status),
  }
}

function plantMetrics({
  locationId,
  workOrders,
  logs,
  pmPlans,
  dateFrom,
  dateTo,
  now,
  woById,
}) {
  const wos = workOrders.filter((row) => row.assigned_location_id === locationId)
  const locLogs = logs.filter((row) => woById.get(row.work_order_id)?.assigned_location_id === locationId)

  const openWos = wos.filter((row) => WO_OPEN_STATUSES.includes(row.status)).length
  const inProgress = wos.filter((row) => WO_IN_PROGRESS_STATUSES.includes(row.status)).length
  const completed = wos.filter((row) => (
    WO_TERMINAL_STATUSES.includes(row.status)
    && inPeriod(row.work_end_at || row.updated_at, dateFrom, dateTo)
  )).length
  const overdueWos = wos.filter((row) => isWorkOrderOverdue(row, now)).length
  const breakdownHours = round1(wos.reduce((sum, row) => {
    const inRange = inPeriod(row.created_at, dateFrom, dateTo)
      || inPeriod(row.work_start_at, dateFrom, dateTo)
      || inPeriod(row.work_end_at, dateFrom, dateTo)
    if (!inRange) return sum
    return sum + (Number(row.breakdown_duration_hours) || 0)
  }, 0))
  const openLogs = locLogs.filter((row) => row.day_status === 'open').length
  const closedLogs = locLogs.filter((row) => row.day_status === 'closed').length
  const labour = locLogs.reduce((sum, row) => sum + (Number(row.labour_count) || 0), 0)
  const materialLines = locLogs.reduce((sum, row) => sum + sanitizeDailyLogMaterials(row.materials).length, 0)
  const pmOverdue = pmPlans.filter((plan) => (
    plan.location_id === locationId && resolveLivePlanStatus(plan, now) === 'overdue'
  )).length

  return {
    open_wos: openWos,
    in_progress: inProgress,
    completed,
    overdue_wos: overdueWos,
    breakdown_hours: breakdownHours,
    open_logs: openLogs,
    closed_logs: closedLogs,
    labour,
    material_lines: materialLines,
    pm_overdue: pmOverdue,
  }
}

function kpiDelta(current, previous) {
  const curr = Number(current) || 0
  const prev = Number(previous) || 0
  const delta = round1(curr - prev)
  const deltaPct = prev === 0 ? (curr === 0 ? 0 : 100) : round1((delta / prev) * 100)
  return { previous: prev, delta, delta_pct: deltaPct }
}

async function buildPlantReport(orgId, filters, now) {
  const prev = previousEqualRange(filters.dateFrom, filters.dateTo)
  const [locations, openWorkOrders, periodWorkOrders, logs, prevLogs, pmPlans] = await Promise.all([
    loadLocations(orgId, filters.locationId),
    loadWorkOrders(orgId, {
      locationId: filters.locationId,
      statuses: WO_OPEN_STATUSES,
    }),
    loadWorkOrders(orgId, {
      locationId: filters.locationId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    }),
    loadDailyLogs(orgId, { dateFrom: filters.dateFrom, dateTo: filters.dateTo }),
    prev
      ? loadDailyLogs(orgId, { dateFrom: prev.date_from, dateTo: prev.date_to })
      : Promise.resolve([]),
    fetchAllPages(() => (
      supabaseAdmin
        .from('pm_plans')
        .select('id, location_id, status, next_due_at, grace_days')
        .eq('org_id', orgId)
        .neq('status', 'inactive')
    )),
  ])

  const workOrdersById = new Map()
  for (const row of [...openWorkOrders, ...periodWorkOrders]) {
    workOrdersById.set(row.id, row)
  }
  const workOrders = [...workOrdersById.values()]
  const woById = workOrdersById
  const logsForPlant = (list) => list.filter((log) => {
    const wo = woById.get(log.work_order_id)
    if (!wo) return false
    if (filters.locationId && wo.assigned_location_id !== filters.locationId) return false
    return true
  })

  const currentLogs = logsForPlant(logs)
  const previousLogs = logsForPlant(prevLogs)
  const scopedPlans = filters.locationId
    ? pmPlans.filter((plan) => plan.location_id === filters.locationId)
    : pmPlans

  const plants = (filters.locationId
    ? locations.filter((loc) => loc.id === filters.locationId)
    : locations
  ).filter((loc) => loc.is_active !== false)

  const rows = plants.map((loc) => {
    const metrics = plantMetrics({
      locationId: loc.id,
      workOrders,
      logs: currentLogs,
      pmPlans: scopedPlans,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      now,
      woById,
    })
    return { id: loc.id, plant: loc.name, ...metrics }
  }).filter((row) => {
    if (!filters.search) return true
    return matchesSearch(row.plant, filters.search)
  })

  const sum = (key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0)
  const prevTotals = plants.reduce((acc, loc) => {
    const metrics = plantMetrics({
      locationId: loc.id,
      workOrders,
      logs: previousLogs,
      pmPlans: scopedPlans,
      dateFrom: prev?.date_from || filters.dateFrom,
      dateTo: prev?.date_to || filters.dateTo,
      now,
      woById,
    })
    for (const key of Object.keys(metrics)) {
      acc[key] = (acc[key] || 0) + (Number(metrics[key]) || 0)
    }
    return acc
  }, {})

  const withDelta = (key, label, value) => ({
    key,
    label,
    value,
    ...kpiDelta(value, prevTotals[key]),
  })

  const kpis = [
    { key: 'open_wos', label: 'Open WOs', value: sum('open_wos') },
    { key: 'in_progress', label: 'In progress', value: sum('in_progress') },
    withDelta('completed', 'Completed', sum('completed')),
    { key: 'overdue_wos', label: 'Overdue WOs', value: sum('overdue_wos') },
    withDelta('breakdown_hours', 'Breakdown hours', round1(sum('breakdown_hours'))),
    withDelta('open_logs', 'Open logs', sum('open_logs')),
    { key: 'pm_overdue', label: 'PM overdue', value: sum('pm_overdue') },
  ]

  const status_counts = [
    { status: 'open', count: sum('open_wos'), label: 'Open' },
    { status: 'in_progress', count: sum('in_progress'), label: 'In progress' },
    { status: 'completed', count: sum('completed'), label: 'Completed' },
    { status: 'overdue', count: sum('overdue_wos'), label: 'Overdue' },
  ]

  return { rows, kpis, status_counts, comparison_period: prev }
}

async function buildOverdueReport(orgId, filters, now) {
  const workOrders = await loadWorkOrders(orgId, {
    locationId: filters.locationId,
    statuses: WO_OPEN_STATUSES,
  })
  const overdue = workOrders.filter((row) => isWorkOrderOverdue(row, now))
  const [enriched, woStatuses] = await Promise.all([
    enrichWorkOrders(orgId, overdue),
    listOrgStatuses(orgId, 'work_order', { includeInactive: true }),
  ])

  const mapped = enriched
    .map((row) => {
      const dueAt = workOrderDueAt(row)
      return {
        id: row.id,
        wo_number: row.wo_number,
        short_description: plainTextFromRich(row.short_description),
        plant: row.plant,
        department: row.department,
        priority: row.priority || '',
        status: row.status || '',
        source: row.source_type || '',
        due_at: dueAt,
        aging_days: agingDays(dueAt, now),
        progress_percent: resolveProgressPercent(row, woStatuses),
        assignees: row.assignees,
        equipment: row.equipment,
        pm_plan_number: row.pm_plan_number,
        _equipment_id: row.equipment_id || null,
      }
    })

  const valuesByEquipment = await loadEquipmentValuesByIds(
    orgId,
    mapped.map((row) => row._equipment_id).filter(Boolean),
  )

  const rows = mapped
    .filter((row) => {
      if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
      if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
      if (!filters.search) return true
      return [
        row.wo_number,
        row.short_description,
        row.plant,
        row.department,
        row.priority,
        row.status,
        row.source,
        row.assignees,
        row.equipment,
        row.pm_plan_number,
      ].some((value) => matchesSearch(value, filters.search))
    })
    .sort((a, b) => b.aging_days - a.aging_days)

  const highPriority = rows.filter((row) => ['high', 'urgent', 'critical'].includes(String(row.priority || '').toLowerCase())).length
  const avgAging = rows.length
    ? Math.round(rows.reduce((sum, row) => sum + row.aging_days, 0) / rows.length)
    : 0

  const kpis = [
    { key: 'overdue', label: 'Overdue WOs', value: rows.length },
    { key: 'aging_avg', label: 'Avg aging (days)', value: avgAging },
    { key: 'high_priority', label: 'High / urgent', value: highPriority },
    { key: 'oldest', label: 'Oldest (days)', value: rows[0]?.aging_days || 0 },
  ]

  const withCatalog = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })

  return {
    rows: withCatalog.map((row) => stripPrivateReportKeys(row, ['_equipment_id'])),
    kpis,
    status_counts: tallyStatusCounts(rows),
  }
}

function readEquipmentFieldValue(row) {
  if (!row) return ''
  if (Array.isArray(row.value_json?.values)) {
    return row.value_json.values.map((value) => String(value || '').trim()).filter(Boolean).join(', ')
  }
  return String(row.value_text ?? '').trim()
}

async function loadEquipmentValuesByIds(orgId, equipmentIds) {
  const map = new Map()
  const unique = [...new Set((equipmentIds || []).filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('equipment_values')
      .select('equipment_id, field_id, value_text, value_json')
      .eq('org_id', orgId)
      .in('equipment_id', chunk)
    if (error) throw error
    for (const row of data || []) {
      if (!map.has(row.equipment_id)) map.set(row.equipment_id, {})
      map.get(row.equipment_id)[row.field_id] = readEquipmentFieldValue(row)
    }
  }
  return map
}

function resolveOrderType(workOrder, workRequest) {
  if (workOrder?.source_type === 'preventive_maintenance' || workOrder?.pm_plan_id) return 'scheduled'
  if (workRequest?.request_type === 'inter_department') return 'external'
  return 'internal'
}

function sameText(left, right) {
  return String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase()
}

async function loadEquipmentCatalog(orgId, locationId) {
  const rows = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('equipment')
      .select('id, name, code, location_id, department_id, area_id, is_active, areas(id, name), org_locations(id, name)')
      .eq('org_id', orgId)
      .eq('is_active', true)
    if (locationId) query = query.eq('location_id', locationId)
    return query.order('name')
  })
  const valuesByEquipment = await loadEquipmentValuesByIds(orgId, rows.map((row) => row.id))
  return rows.map((row) => {
    const values = valuesByEquipment.get(row.id) || {}
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      area_id: row.area_id || null,
      area_name: row.areas?.name || '',
      location_id: row.location_id || null,
      location_name: row.org_locations?.name || '',
      department_id: row.department_id || null,
      field_values: values,
    }
  })
}

function uniqueCatalogValueOptions(equipmentRows, fieldId) {
  const seen = new Set()
  const out = []
  for (const row of equipmentRows || []) {
    const text = String(row?.field_values?.[fieldId] || '').trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ value: text, label: text })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}

function statusEntityForReportKey(reportKey) {
  if (
    reportKey === WORK_REQUEST_REPORT_KEY
    || reportKey === 'wr-summary'
    || reportKey === 'wr-approval-conversion'
  ) return 'work_request'
  if (reportKey === 'tasks' || reportKey === 'task-summary') return 'task'
  return 'work_order'
}

export async function getReportFilterOptions(orgId, session, { reportKey } = {}) {
  const locationId = resolveReportLocationFilter(session, null)
  const statusEntity = statusEntityForReportKey(reportKey || UNIFIED_REPORT_KEY)
  const isPmPrebuilt = String(reportKey || '').startsWith('pm-')
  const isAssetCost = reportKey === 'asset-maintenance-cost'
  const isTaskSummary = reportKey === 'task-summary'
  const isWarrantyExpiry = reportKey === 'warranty-expiry'
  const isVendorActivity = reportKey === 'vendor-activity'
  const isSupportSummary = reportKey === 'support-ticket-summary'
  const loadVendors = isAssetCost || isWarrantyExpiry || isVendorActivity

  // Guardrails: filter-option catalogs can become extremely large for big orgs.
  // These caps keep "ready report configure" responsive while preserving response shapes.
  const MAX_FILTER_DEPARTMENTS = 500
  const MAX_FILTER_EMPLOYEES = 500

  let departmentsQuery = supabaseAdmin
    .from('departments')
    .select('id, name, location_id, all_locations, is_active')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('name')
    .limit(MAX_FILTER_DEPARTMENTS)

  let employeesQuery = supabaseAdmin
    .from('org_employees')
    .select('id, name, profile_id, location_id, is_active')
    .eq('org_id', orgId)
    .eq('is_active', true)
    .order('name')

  if (locationId) {
    employeesQuery = employeesQuery.eq('location_id', locationId)
  }
  employeesQuery = employeesQuery.limit(MAX_FILTER_EMPLOYEES)

  const [locations, departmentsResult, employeesResult, statuses, jobNatures, equipment, catalogFields, activityTypesResult, pmPlansResult, vendorsResult, taskCategoriesResult, taskPrioritiesResult, supportAssigneesResult] = await Promise.all([
    loadLocations(orgId, locationId),
    departmentsQuery,
    employeesQuery,
    listOrgStatuses(orgId, statusEntity, { includeInactive: true }),
    resolveJobNatureChoiceList(orgId),
    loadEquipmentCatalog(orgId, locationId),
    loadOrgCatalogFields(orgId).catch(() => []),
    isPmPrebuilt
      ? supabaseAdmin.from('pm_activity_types').select('id, name').eq('org_id', orgId).order('name')
      : Promise.resolve({ data: [] }),
    isPmPrebuilt
      ? supabaseAdmin.from('pm_plans').select('id, plan_number, name').eq('org_id', orgId).order('plan_number').limit(500)
      : Promise.resolve({ data: [] }),
    loadVendors
      ? supabaseAdmin.from('vendors').select('id, name').eq('org_id', orgId).order('name').limit(500)
      : Promise.resolve({ data: [] }),
    isTaskSummary
      ? supabaseAdmin.from('task_categories').select('id, name').eq('org_id', orgId).eq('is_active', true).order('name')
      : Promise.resolve({ data: [] }),
    isTaskSummary
      ? supabaseAdmin.from('task_priorities').select('id, name').eq('org_id', orgId).eq('is_active', true).order('sort_order').order('name')
      : Promise.resolve({ data: [] }),
    isSupportSummary
      ? supabaseAdmin.from('support_tickets').select('assignee_name').eq('org_id', orgId).not('assignee_name', 'is', null).limit(500)
      : Promise.resolve({ data: [] }),
  ])

  if (departmentsResult.error) throw departmentsResult.error
  if (employeesResult.error) throw employeesResult.error
  if (activityTypesResult?.error) throw activityTypesResult.error
  if (pmPlansResult?.error) throw pmPlansResult.error
  if (vendorsResult?.error) throw vendorsResult.error
  if (taskCategoriesResult?.error) throw taskCategoriesResult.error
  if (taskPrioritiesResult?.error) throw taskPrioritiesResult.error
  if (supportAssigneesResult?.error) throw supportAssigneesResult.error

  let departments = departmentsResult.data || []
  let employees = employeesResult.data || []
  if (locationId) {
    departments = departments.filter((row) => row.all_locations || row.location_id === locationId)
    employees = employees.filter((row) => row.location_id === locationId)
  }

  const createdBy = []
  const seenProfiles = new Set()
  for (const employee of employees) {
    if (!employee.profile_id || seenProfiles.has(employee.profile_id)) continue
    seenProfiles.add(employee.profile_id)
    createdBy.push({ value: employee.profile_id, label: employee.name })
  }

  const catalog_fields = catalogParentFields(catalogFields).map((field) => ({
    id: field.id,
    name: field.name,
    options: uniqueCatalogValueOptions(equipment, field.id),
  }))

  const pmStatuses = [
    { value: 'active', label: 'Active' },
    { value: 'overdue', label: 'Overdue' },
    { value: 'inactive', label: 'Inactive' },
  ]

  return {
    report_key: reportKey || UNIFIED_REPORT_KEY,
    order_types: ORDER_TYPE_OPTIONS,
    priorities: isTaskSummary
      ? (taskPrioritiesResult.data || []).map((row) => ({ value: row.id, label: row.name }))
      : isSupportSummary
        ? TICKET_PRIORITIES.map((row) => ({ value: row.id, label: row.label }))
        : REPORT_PRIORITY_OPTIONS,
    statuses: reportKey === 'pm-schedule-due'
      ? pmStatuses
      : isWarrantyExpiry
        ? [
          { value: 'active', label: 'Active' },
          { value: 'expiring_soon', label: 'Expiring Soon' },
          { value: 'expired', label: 'Expired' },
          { value: 'not_yet_active', label: 'Not Yet Active' },
          { value: 'incomplete', label: 'Incomplete' },
        ]
        : isSupportSummary
          ? TICKET_STATUSES.map((row) => ({ value: row.id, label: row.label }))
          : (statuses || []).map((row) => ({ value: row.key, label: row.name })),
    job_natures: jobNatures,
    departments: departments.map((row) => ({ value: row.id, label: row.name })),
    locations: locations.map((row) => ({ value: row.id, label: row.name })),
    catalog_fields,
    created_by: createdBy,
    reported_by: createdBy,
    equipment,
    activity_types: (activityTypesResult.data || []).map((row) => ({ value: row.id, label: row.name })),
    pm_plans: (pmPlansResult.data || []).map((row) => ({
      value: row.id,
      label: row.plan_number ? `${row.plan_number} — ${row.name || ''}`.trim() : (row.name || row.id),
    })),
    schedule_types: [
      { value: 'calendar', label: 'Calendar' },
      { value: 'meter', label: 'Meter' },
      { value: 'both', label: 'Whichever comes first' },
    ],
    compliance_statuses: [
      { value: 'on_time', label: 'On Time' },
      { value: 'late', label: 'Late' },
      { value: 'overdue', label: 'Overdue' },
      { value: 'pending', label: 'Pending' },
    ],
    asset_statuses: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
    meter_required_options: [
      { value: 'yes', label: 'Meter tracking required' },
      { value: 'no', label: 'No meter tracking' },
    ],
    vendors: (vendorsResult.data || []).map((row) => ({ value: row.id, label: row.name })),
    categories: isSupportSummary
      ? TICKET_CATEGORIES.map((name) => ({ value: name, label: name }))
      : (taskCategoriesResult.data || []).map((row) => ({ value: row.id, label: row.name })),
    task_types: [
      { value: 'one_time', label: 'One-time' },
      { value: 'recurring', label: 'Recurring' },
    ],
    overdue_statuses: [
      { value: 'overdue', label: 'Overdue' },
      { value: 'not_overdue', label: 'Not Overdue' },
    ],
    expiry_periods: [
      { value: 'expired', label: EXPIRY_PERIOD_LABELS.expired },
      { value: 'within_7', label: EXPIRY_PERIOD_LABELS.within_7 },
      { value: 'within_30', label: EXPIRY_PERIOD_LABELS.within_30 },
      { value: 'within_60', label: EXPIRY_PERIOD_LABELS.within_60 },
      { value: 'within_90', label: EXPIRY_PERIOD_LABELS.within_90 },
      { value: 'beyond_90', label: EXPIRY_PERIOD_LABELS.beyond_90 },
    ],
    vendor_statuses: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
    sla_statuses: [
      { value: 'within_sla', label: 'Within SLA' },
      { value: 'breached', label: 'SLA Breached' },
      { value: 'not_applicable', label: 'SLA Not Applicable' },
    ],
    resolution_statuses: [
      { value: 'open', label: 'Open' },
      { value: 'resolved', label: 'Resolved' },
      { value: 'closed', label: 'Closed' },
    ],
    assigned_to: isSupportSummary
      ? [...new Set((supportAssigneesResult.data || []).map((row) => row.assignee_name).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ value: name, label: name }))
      : employees.map((row) => ({ value: row.id, label: row.name })),
    can_select_location: !locationId,
    location_id: locationId,
  }
}

const WR_REPORT_SELECT = [
  'id',
  'request_number',
  'status',
  'request_type',
  'request_date',
  'created_at',
  'order_from_department_id',
  'order_to_department_id',
  'equipment_id',
  'requested_by',
  'priority',
  'short_description',
  'problem_description',
  'job_nature',
  'remarks',
  'is_breakdown',
  'execution_status',
].join(', ')

const WR_PREBUILT_SELECT = [
  WR_REPORT_SELECT,
  'approved_by',
  'approved_at',
  'approval_remarks',
  'rejection_reason',
  'manual_work_order_id',
].join(', ')

const PM_REPORT_SELECT = [
  'id',
  'plan_number',
  'name',
  'department_id',
  'location_id',
  'area_id',
  'equipment_id',
  'activity_type_id',
  'work_center',
  'priority',
  'status',
  'schedule_type',
  'start_date',
  'end_date',
  'next_due_at',
  'estimated_labour_hours',
  'contractor_vendor_id',
  'created_by',
  'created_at',
].join(', ')

async function loadWorkRequestsForReport(orgId, {
  locationId,
  dateFrom,
  dateTo,
  select = WR_REPORT_SELECT,
} = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('work_requests')
      .select(select)
      .eq('org_id', orgId)
      .neq('status', 'draft')
    if (dateFrom) query = query.gte('request_date', dateFrom)
    if (dateTo) query = query.lte('request_date', dateTo)
    return query.order('request_date', { ascending: false })
  }).then(async (rows) => {
    if (!locationId) return rows
    const deptIds = rows.flatMap((row) => [row.order_to_department_id, row.order_from_department_id])
    const eqIds = rows.map((row) => row.equipment_id)
    const [deptMap, eqMap] = await Promise.all([
      fetchByIds('departments', 'id, location_id, all_locations', deptIds),
      fetchByIds('equipment', 'id, location_id', eqIds),
    ])
    return rows.filter((row) => {
      const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
      if (equipment?.location_id === locationId) return true
      const orderTo = row.order_to_department_id ? deptMap.get(row.order_to_department_id) : null
      if (orderTo && (orderTo.all_locations || orderTo.location_id === locationId)) return true
      const orderFrom = row.order_from_department_id ? deptMap.get(row.order_from_department_id) : null
      if (orderFrom && (orderFrom.all_locations || orderFrom.location_id === locationId)) return true
      return false
    })
  })
}

async function loadWrSubmitTimesByRequest(orgId, requestIds) {
  const map = new Map()
  const unique = [...new Set((requestIds || []).filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('work_request_timeline')
      .select('work_request_id, event_type, created_at')
      .eq('org_id', orgId)
      .in('work_request_id', chunk)
      .eq('event_type', 'created')
      .order('created_at', { ascending: true })
    if (error) throw error
    for (const row of data || []) {
      if (map.has(row.work_request_id)) continue
      map.set(row.work_request_id, row.created_at || null)
    }
  }
  return map
}

function matchesBreakdownFilter(isBreakdownFlag, filterValue) {
  if (!filterValue) return true
  const normalized = String(filterValue).trim().toLowerCase()
  if (normalized === 'yes' || normalized === 'true' || normalized === '1' || normalized === 'breakdown') {
    return Boolean(isBreakdownFlag)
  }
  if (normalized === 'no' || normalized === 'false' || normalized === '0' || normalized === 'non-breakdown') {
    return !isBreakdownFlag
  }
  return true
}

function matchesConversionFilter(row, filterValue) {
  if (!filterValue) return true
  const normalized = String(filterValue).trim().toLowerCase()
  const converted = isConvertedRow(row)
  if (normalized === 'converted') return converted
  if (normalized === 'not_converted' || normalized === 'not-converted') return !converted
  return true
}

async function mapPrebuiltWorkRequestRows(orgId, requests) {
  const eqIds = requests.map((row) => row.equipment_id)
  const deptIds = requests.flatMap((row) => [row.order_from_department_id, row.order_to_department_id])
  const peopleIds = requests.flatMap((row) => [row.requested_by, row.approved_by])
  const woIds = requests.map((row) => row.manual_work_order_id)
  const requestIds = requests.map((row) => row.id)

  const [eqMap, deptMap, peopleMap, woMap, submitMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id', eqIds),
    fetchByIds('departments', 'id, name, location_id, all_locations', deptIds),
    loadTimelineActors(orgId, peopleIds),
    fetchByIds('manual_work_orders', 'id, wo_number, source_type, scheduled_at', woIds),
    loadWrSubmitTimesByRequest(orgId, requestIds),
  ])

  const areaIds = [...eqMap.values()].map((row) => row.area_id)
  const locIds = [
    ...[...eqMap.values()].map((row) => row.location_id),
    ...[...deptMap.values()].map((row) => row.location_id),
  ]
  const [areaMap, locMap] = await Promise.all([
    fetchByIds('areas', 'id, name, location_id', areaIds),
    fetchByIds('org_locations', 'id, name', locIds),
  ])

  return requests.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const area = equipment?.area_id ? areaMap.get(equipment.area_id) : null
    const orderTo = row.order_to_department_id ? deptMap.get(row.order_to_department_id) : null
    const orderFrom = row.order_from_department_id ? deptMap.get(row.order_from_department_id) : null
    const plantId = equipment?.location_id || area?.location_id || orderTo?.location_id || orderFrom?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    const requester = row.requested_by ? peopleMap.get(row.requested_by) : null
    const approver = row.approved_by ? peopleMap.get(row.approved_by) : null
    const linkedWo = row.manual_work_order_id ? woMap.get(row.manual_work_order_id) : null
    const linkedWoNumber = linkedWo ? displayWorkOrderNumber(linkedWo) : ''
    const submittedAt = submitMap.get(row.id) || null
    const converted = Boolean(row.manual_work_order_id)

    return {
      id: row.id,
      request_number: row.request_number || '',
      request_date: String(row.request_date || row.created_at || '').slice(0, 10),
      request_type: row.request_type || '',
      status: row.status || '',
      priority: row.priority || '',
      order_from: orderFrom?.name || '',
      order_to: orderTo?.name || '',
      department: orderFrom?.name || orderTo?.name || '',
      plant: plant?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      requester: requester?.name || requester?.full_name || '',
      reported_by: requester?.name || requester?.full_name || '',
      execution_status: row.execution_status || '',
      is_breakdown: row.is_breakdown ? 'Yes' : 'No',
      linked_wo_number: linkedWoNumber,
      wo_number: linkedWoNumber,
      manual_work_order_id: row.manual_work_order_id || null,
      approved_by: approver?.name || approver?.full_name || '',
      approved_at: row.approved_at || '',
      decision_by: approver?.name || approver?.full_name || '',
      approval_remarks: plainTextFromRich(row.approval_remarks),
      rejection_reason: plainTextFromRich(row.rejection_reason),
      submitted_at: submittedAt || '',
      conversion_status: converted ? 'Converted' : 'Not Converted',
      _order_from_id: row.order_from_department_id || null,
      _order_to_id: row.order_to_department_id || null,
      _plant_id: plantId,
      _equipment_id: equipment?.id || null,
      _reported_by: row.requested_by || null,
      _approved_by: row.approved_by || null,
      _is_breakdown: Boolean(row.is_breakdown),
      _converted: converted,
    }
  })
}

function filterPrebuiltWorkRequestRows(rows, filters) {
  return rows.filter((row) => {
    if (filters.orderFromId && row._order_from_id !== filters.orderFromId) return false
    if (filters.orderToId && row._order_to_id !== filters.orderToId) return false
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.executionStatus && row.execution_status !== filters.executionStatus) return false
    if (filters.requestType && row.request_type !== filters.requestType) return false
    if (!matchesBreakdownFilter(row._is_breakdown, filters.isBreakdown)) return false
    if (!matchesConversionFilter(row, filters.conversionStatus)) return false
    if (filters.reportedBy && row._reported_by !== filters.reportedBy) return false
    if (filters.approvedBy && row._approved_by !== filters.approvedBy) return false
    if (!filters.search) return true
    return [
      row.request_number,
      row.request_date,
      row.request_type,
      row.status,
      row.priority,
      row.order_from,
      row.order_to,
      row.department,
      row.plant,
      row.equipment,
      row.requester,
      row.execution_status,
      row.linked_wo_number,
      row.approved_by,
      row.decision_by,
      row.conversion_status,
      row.approval_remarks,
      row.rejection_reason,
    ].some((value) => matchesSearch(value, filters.search))
  })
}

function publicPrebuiltWrRows(rows, extraPrivateKeys = []) {
  return rows.map((row) => stripPrivateReportKeys(row, [
    '_order_from_id',
    '_order_to_id',
    '_plant_id',
    '_equipment_id',
    '_reported_by',
    '_approved_by',
    '_is_breakdown',
    '_converted',
    'manual_work_order_id',
    'wo_number',
    'reported_by',
    ...extraPrivateKeys,
  ]))
}

async function buildWrSummaryReport(orgId, filters) {
  const requests = await loadWorkRequestsForReport(orgId, {
    locationId: filters.locationId,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    select: WR_PREBUILT_SELECT,
  })
  const mapped = await mapPrebuiltWorkRequestRows(orgId, requests)
  const rows = filterPrebuiltWorkRequestRows(mapped, filters)
  const publicRows = publicPrebuiltWrRows(rows).map((row) => ({
    ...row,
    approved_at: row.approved_at ? formatDisplayDateTime(row.approved_at) : '',
  }))

  return {
    rows: publicRows,
    kpis: buildWrSummaryKpis(rows),
    status_counts: tallyStatusCounts(rows),
    charts: {
      by_status: wrChartCountsByKey(rows, (row) => row.status),
      by_priority: wrChartCountsByKey(rows, (row) => row.priority || '—'),
      by_department: wrChartCountsByKey(rows, (row) => row.order_from || row.department || '—'),
    },
  }
}

async function buildWrApprovalConversionReport(orgId, filters) {
  const requests = await loadWorkRequestsForReport(orgId, {
    locationId: filters.locationId,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    select: WR_PREBUILT_SELECT,
  })
  const mapped = await mapPrebuiltWorkRequestRows(orgId, requests)
  const rows = filterPrebuiltWorkRequestRows(mapped, filters)
  const publicRows = publicPrebuiltWrRows(rows, []).map((row) => ({
    ...row,
    submitted_at: row.submitted_at
      ? formatDisplayDateTime(row.submitted_at)
      : (row.request_date ? formatCalendarDate(row.request_date) : ''),
    approved_at: row.approved_at ? formatDisplayDateTime(row.approved_at) : '',
  }))

  return {
    rows: publicRows,
    kpis: buildWrApprovalKpis(rows),
    status_counts: tallyStatusCounts(rows),
    charts: {
      by_approval_status: wrChartCountsByKey(rows, approvalStatusBucket),
      by_department: wrChartCountsByKey(rows, (row) => row.department || row.order_from || '—'),
      approval_trend: approvalTrendByDay(rows),
    },
  }
}

async function loadPmPlansForReport(orgId, { locationId, dateFrom, dateTo } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('pm_plans')
      .select(PM_REPORT_SELECT)
      .eq('org_id', orgId)
    if (locationId) query = query.eq('location_id', locationId)
    if (dateFrom) query = query.gte('next_due_at', `${dateFrom}T00:00:00.000Z`)
    if (dateTo) query = query.lte('next_due_at', `${dateTo}T23:59:59.999Z`)
    return query.order('next_due_at', { ascending: true })
  })
}

async function loadPmTechniciansByPlan(orgId, planIds) {
  const map = new Map()
  const unique = [...new Set((planIds || []).filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('pm_plan_technicians')
      .select('plan_id, employee_id, org_employees(id, name)')
      .eq('org_id', orgId)
      .in('plan_id', chunk)
    if (error) throw error
    for (const row of data || []) {
      const name = row.org_employees?.name
      const id = row.org_employees?.id || row.employee_id
      if (!name && !id) continue
      if (!map.has(row.plan_id)) map.set(row.plan_id, [])
      map.get(row.plan_id).push({ id, name: name || '' })
    }
  }
  return map
}

async function buildWorkRequestReport(orgId, filters) {
  const requests = await loadWorkRequestsForReport(orgId, {
    locationId: filters.locationId,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  })
  const eqIds = requests.map((row) => row.equipment_id)
  const deptIds = requests.flatMap((row) => [row.order_from_department_id, row.order_to_department_id])
  const reporterIds = requests.map((row) => row.requested_by)

  const [eqMap, deptMap, peopleMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id', eqIds),
    fetchByIds('departments', 'id, name, location_id, all_locations', deptIds),
    loadTimelineActors(orgId, reporterIds),
  ])

  const areaIds = [...eqMap.values()].map((row) => row.area_id)
  const locIds = [
    ...[...eqMap.values()].map((row) => row.location_id),
    ...[...deptMap.values()].map((row) => row.location_id),
  ]
  const [areaMap, locMap, valuesByEquipment] = await Promise.all([
    fetchByIds('areas', 'id, name, location_id', areaIds),
    fetchByIds('org_locations', 'id, name', locIds),
    loadEquipmentValuesByIds(orgId, [...eqMap.keys()]),
  ])

  const rows = requests.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const area = equipment?.area_id ? areaMap.get(equipment.area_id) : null
    const orderTo = row.order_to_department_id ? deptMap.get(row.order_to_department_id) : null
    const orderFrom = row.order_from_department_id ? deptMap.get(row.order_from_department_id) : null
    const plantId = equipment?.location_id || area?.location_id || orderTo?.location_id || orderFrom?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    const reporter = row.requested_by ? peopleMap.get(row.requested_by) : null

    return {
      id: row.id,
      request_number: row.request_number || '',
      request_date: String(row.request_date || row.created_at || '').slice(0, 10),
      request_type: row.request_type || '',
      status: row.status || '',
      priority: row.priority || '',
      job_nature: row.job_nature || '',
      order_from: orderFrom?.name || '',
      order_to: orderTo?.name || '',
      plant: plant?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      reported_by: reporter?.name || reporter?.full_name || '',
      short_description: plainTextFromRich(row.short_description),
      problem_description: plainTextFromRich(row.problem_description),
      remarks: plainTextFromRich(row.remarks),
      execution_status: row.execution_status || '',
      is_breakdown: row.is_breakdown ? 'Yes' : 'No',
      _order_from_id: row.order_from_department_id || null,
      _order_to_id: row.order_to_department_id || null,
      _plant_id: plantId,
      _equipment_id: equipment?.id || null,
      _reported_by: row.requested_by || null,
    }
  }).filter((row) => {
    if (filters.orderFromId && row._order_from_id !== filters.orderFromId) return false
    if (filters.orderToId && row._order_to_id !== filters.orderToId) return false
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.jobNature && !sameText(row.job_nature, filters.jobNature)) return false
    if (filters.reportedBy && row._reported_by !== filters.reportedBy) return false
    if (!filters.search) return true
    return [
      row.request_number,
      row.request_date,
      row.request_type,
      row.status,
      row.priority,
      row.job_nature,
      row.order_from,
      row.order_to,
      row.plant,
      row.equipment,
      row.reported_by,
      row.short_description,
      row.problem_description,
      row.remarks,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const openStatuses = new Set(['submitted', 'pending_approval', 'need_info', 'info_provided'])
  const approved = rows.filter((row) => row.status === 'approved').length
  const converted = rows.filter((row) => row.status === 'converted').length
  const rejected = rows.filter((row) => row.status === 'rejected' || row.status === 'cancelled').length
  const open = rows.filter((row) => openStatuses.has(row.status)).length

  const enriched = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    formLayoutId: 'work_request.create',
    attachFormFieldValueMaps,
    loadEquipmentValuesByIds,
  })
  const enrichedRows = enriched.map((row) => stripPrivateReportKeys(row, [
    '_order_from_id',
    '_order_to_id',
    '_plant_id',
    '_equipment_id',
    '_reported_by',
  ]))

  return {
    rows: enrichedRows,
    kpis: [
      { key: 'total', label: 'Work requests', value: rows.length },
      { key: 'open', label: 'Open', value: open },
      { key: 'in_progress', label: 'Approved', value: approved },
      { key: 'completed', label: 'Converted', value: converted },
      { key: 'overdue', label: 'Rejected / Cancelled', value: rejected },
    ],
    status_counts: tallyStatusCounts(rows),
  }
}

async function buildPmPlanReport(orgId, filters, now) {
  const plans = await loadPmPlansForReport(orgId, {
    locationId: filters.locationId,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  })
  const eqIds = plans.map((row) => row.equipment_id)
  const locIds = plans.map((row) => row.location_id)
  const areaIds = plans.map((row) => row.area_id)
  const deptIds = plans.map((row) => row.department_id)
  const activityIds = plans.map((row) => row.activity_type_id)
  const vendorIds = plans.map((row) => row.contractor_vendor_id)
  const creatorIds = plans.map((row) => row.created_by)
  const planIds = plans.map((row) => row.id)

  const [eqMap, locMap, areaMap, deptMap, activityMap, vendorMap, peopleMap, techMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('areas', 'id, name, location_id', areaIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('pm_activity_types', 'id, name', activityIds),
    fetchByIds('vendors', 'id, name', vendorIds),
    loadTimelineActors(orgId, creatorIds),
    loadPmTechniciansByPlan(orgId, planIds),
  ])
  const valuesByEquipment = await loadEquipmentValuesByIds(orgId, [...eqMap.keys()])

  const rows = plans.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const area = row.area_id ? areaMap.get(row.area_id) : (equipment?.area_id ? areaMap.get(equipment.area_id) : null)
    const plantId = row.location_id || equipment?.location_id || area?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    const department = row.department_id ? deptMap.get(row.department_id) : null
    const activity = row.activity_type_id ? activityMap.get(row.activity_type_id) : null
    const contractor = row.contractor_vendor_id ? vendorMap.get(row.contractor_vendor_id) : null
    const creator = row.created_by ? peopleMap.get(row.created_by) : null
    const assignees = techMap.get(row.id) || []
    const dueAt = row.next_due_at || null
    const overdue = Boolean(
      dueAt
      && !['inactive', 'completed'].includes(String(row.status || ''))
      && new Date(dueAt) < now,
    )

    return {
      id: row.id,
      plan_number: row.plan_number || '',
      name: row.name || '',
      status: row.status || '',
      priority: row.priority || '',
      schedule_type: row.schedule_type || '',
      activity_type: activity?.name || '',
      plant: plant?.name || '',
      department: department?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      work_center: row.work_center || '',
      next_due_at: dueAt || '',
      start_date: row.start_date || '',
      end_date: row.end_date || '',
      assignees: assignees.map((item) => item.name).filter(Boolean).join(', '),
      created_by: creator?.name || creator?.full_name || '',
      estimated_labour_hours: row.estimated_labour_hours ?? '',
      contractor: contractor?.name || '',
      _plant_id: plantId,
      _equipment_id: equipment?.id || null,
      _created_by: row.created_by || null,
      _assignee_ids: assignees.map((item) => item.id).filter(Boolean),
      _overdue: overdue,
    }
  }).filter((row) => {
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.createdBy && row._created_by !== filters.createdBy) return false
    if (filters.assignedTo && !row._assignee_ids.includes(filters.assignedTo)) return false
    if (!filters.search) return true
    return [
      row.plan_number,
      row.name,
      row.status,
      row.priority,
      row.schedule_type,
      row.activity_type,
      row.plant,
      row.department,
      row.equipment,
      row.assignees,
      row.created_by,
      row.contractor,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const active = rows.filter((row) => row.status === 'active').length
  const overdue = rows.filter((row) => row._overdue || row.status === 'overdue').length
  const inactive = rows.filter((row) => row.status === 'inactive').length

  const enriched = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })

  return {
    rows: enriched.map((row) => stripPrivateReportKeys(row, [
      '_plant_id',
      '_equipment_id',
      '_created_by',
      '_assignee_ids',
      '_overdue',
    ])),
    kpis: [
      { key: 'total', label: 'PM plans', value: rows.length },
      { key: 'open', label: 'Active', value: active },
      { key: 'overdue', label: 'Overdue', value: overdue },
      { key: 'completed', label: 'Inactive', value: inactive },
    ],
    status_counts: tallyStatusCounts(rows),
  }
}

async function buildUnifiedReport(orgId, filters, now) {
  const workOrders = await loadWorkOrders(orgId, {
    locationId: filters.locationId,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  })
  const wrIds = workOrders.map((row) => row.work_request_id)
  const eqIds = workOrders.map((row) => row.equipment_id)
  const locIds = workOrders.map((row) => row.assigned_location_id)
  const deptIds = workOrders.map((row) => row.assigned_department_id)
  const creatorIds = workOrders.map((row) => row.created_by)
  const requesterIds = workOrders.map((row) => row.requester_id)
  const woIds = workOrders.map((row) => row.id)

  const wrMap = await fetchByIds(
    'work_requests',
    'id, request_type, request_number, order_from_department_id, order_to_department_id, requested_by, job_nature, equipment_id, short_description, problem_description, remarks',
    wrIds,
  )
  const wrDeptIds = [...wrMap.values()].flatMap((row) => [
    row.order_from_department_id,
    row.order_to_department_id,
  ])
  const wrRequesterIds = [...wrMap.values()].map((row) => row.requested_by)

  const [eqMap, locMap, deptMap, assigneeMap, peopleMap, logs, woStatuses] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id, department_id', [
      ...eqIds,
      ...[...wrMap.values()].map((row) => row.equipment_id),
    ]),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', [...deptIds, ...wrDeptIds]),
    loadAssigneesByWorkOrder(orgId, woIds),
    loadTimelineActors(orgId, [...creatorIds, ...requesterIds, ...wrRequesterIds]),
    loadDailyLogs(orgId, { dateFrom: filters.dateFrom, dateTo: filters.dateTo }),
    listOrgStatuses(orgId, 'work_order', { includeInactive: true }),
  ])

  const logsByWo = new Map()
  for (const log of logs) {
    if (!log.work_order_id) continue
    if (!logsByWo.has(log.work_order_id)) logsByWo.set(log.work_order_id, [])
    logsByWo.get(log.work_order_id).push(log)
  }

  const areaIds = [...eqMap.values()].map((row) => row.area_id)
  const extraLocIds = [...eqMap.values()].map((row) => row.location_id).filter((id) => id && !locMap.has(id))
  const [areaMap, extraLocMap, valuesByEquipment] = await Promise.all([
    fetchByIds('areas', 'id, name, location_id', areaIds),
    extraLocIds.length ? fetchByIds('org_locations', 'id, name', extraLocIds) : Promise.resolve(new Map()),
    loadEquipmentValuesByIds(orgId, [...eqMap.keys()]),
  ])
  for (const [id, row] of extraLocMap) locMap.set(id, row)

  const rows = workOrders.map((row) => {
    const workRequest = row.work_request_id ? wrMap.get(row.work_request_id) : null
    const equipment = eqMap.get(row.equipment_id) || (workRequest?.equipment_id ? eqMap.get(workRequest.equipment_id) : null)
    const area = equipment?.area_id ? areaMap.get(equipment.area_id) : null
    const plantId = row.assigned_location_id || equipment?.location_id || area?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    const orderFromId = workRequest?.order_from_department_id || null
    const orderToId = workRequest?.order_to_department_id || row.assigned_department_id || null
    const assignees = assigneeMap.get(row.id) || []
    const creator = row.created_by ? peopleMap.get(row.created_by) : null
    const reporterId = workRequest?.requested_by || row.requester_id || null
    const reporter = reporterId ? peopleMap.get(reporterId) : null
    const orderType = resolveOrderType(row, workRequest)
    const shortDescription = plainTextFromRich(
      workRequest?.short_description
      || row.short_description
      || row.problem_description
      || '',
    )
    const woLogs = logsByWo.get(row.id) || []
    const formMaterials = parseMaterialList(row.material_consumed)
    const logMaterials = rollupMaterialsFromLogs(woLogs)
    const materialConsumed = formatMaterialsCell(formMaterials.length ? formMaterials : logMaterials)
    const workDone = woLogs
      .map((log) => plainTextFromRich(log.work_done))
      .filter(Boolean)
      .join('\n')
    const assignedDept = row.assigned_department_id
      ? deptMap.get(row.assigned_department_id)
      : null

    return {
      id: row.id,
      wo_number: displayWorkOrderNumber(row),
      request_number: workRequest?.request_number || '',
      log_date: String(row.created_at || '').slice(0, 10),
      source: SOURCE_LABELS[row.source_type] || row.source_type || '',
      order_type: orderType,
      order_from: orderFromId ? (deptMap.get(orderFromId)?.name || '') : '',
      order_to: orderToId ? (deptMap.get(orderToId)?.name || '') : '',
      plant: plant?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      job_nature: workRequest?.job_nature || '',
      priority: row.priority || '',
      status: row.status || '',
      progress_percent: resolveProgressPercent(row, woStatuses),
      work_center: row.work_center || '',
      department: assignedDept?.name || '',
      created_by: creator?.name || creator?.full_name || '',
      reported_by: reporter?.name || reporter?.full_name || '',
      assignees: assignees.map((item) => item.name).filter(Boolean).join(', '),
      short_description: shortDescription,
      problem_description: plainTextFromRich(workRequest?.problem_description || row.problem_description),
      remarks: plainTextFromRich(workRequest?.remarks),
      planned_start_at: row.planned_start_at || '',
      planned_end_at: row.planned_end_at || '',
      due_at: workOrderDueAt(row) || '',
      work_start_at: row.work_start_at || '',
      work_end_at: row.work_end_at || '',
      labour_count: row.labour_count ?? '',
      vendor_expense: row.vendor_expense ?? '',
      breakdown_start_at: row.breakdown_start_at || '',
      breakdown_end_at: row.breakdown_end_at || '',
      breakdown_duration_hours: row.breakdown_duration_hours ?? '',
      permit_required: row.permit_required ? 'Yes' : (row.permit_required === false ? 'No' : ''),
      permit_type: formatPermitType(row),
      permit_number: permitField(row, 'number'),
      permit_issue_at: permitField(row, 'issue_at'),
      permit_expiry_at: permitField(row, 'expiry_at'),
      work_done: workDone,
      job_description: plainTextFromRich(row.job_description),
      root_cause: plainTextFromRich(row.root_cause),
      action_taken: plainTextFromRich(row.action_taken),
      material_consumed: materialConsumed,
      special_tools_used: plainTextFromRich(row.special_tools_used),
      safety_precautions: plainTextFromRich(row.safety_precautions),
      dos_and_donts: formatDosDonts(row.dos_and_donts),
      lessons_learned: plainTextFromRich(row.lessons_learned),
      execution_remarks: plainTextFromRich(row.execution_remarks),
      _order_from_id: orderFromId,
      _order_to_id: orderToId,
      _plant_id: plantId,
      _equipment_id: equipment?.id || null,
      _created_by: row.created_by || null,
      _reported_by: reporterId,
      _assignee_ids: assignees.map((item) => item.id).filter(Boolean),
      _overdue: isWorkOrderOverdue(row, now),
    }
  }).filter((row) => {
    if (filters.orderType && row.order_type !== filters.orderType) return false
    if (filters.orderFromId && row._order_from_id !== filters.orderFromId) return false
    if (filters.orderToId && row._order_to_id !== filters.orderToId) return false
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.jobNature && !sameText(row.job_nature, filters.jobNature)) return false
    if (filters.createdBy && row._created_by !== filters.createdBy) return false
    if (filters.reportedBy && row._reported_by !== filters.reportedBy) return false
    if (filters.assignedTo && !row._assignee_ids.includes(filters.assignedTo)) return false
    if (!filters.search) return true
    return [
      row.wo_number,
      row.log_date,
      row.order_type,
      row.order_from,
      row.order_to,
      row.plant,
      row.equipment,
      row.priority,
      row.status,
      row.job_nature,
      row.created_by,
      row.reported_by,
      row.assignees,
      row.short_description,
      row.problem_description,
      row.remarks,
      row.request_number,
      row.source,
      row.work_center,
      row.department,
      row.job_description,
      row.root_cause,
      row.action_taken,
      row.material_consumed,
      row.work_done,
      row.execution_remarks,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const open = rows.filter((row) => WO_OPEN_STATUSES.includes(row.status)).length
  const inProgress = rows.filter((row) => WO_IN_PROGRESS_STATUSES.includes(row.status)).length
  const completed = rows.filter((row) => WO_TERMINAL_STATUSES.includes(row.status)).length
  const overdue = rows.filter((row) => row._overdue).length

  const kpis = [
    { key: 'total', label: 'Work orders', value: rows.length },
    { key: 'open', label: 'Open', value: open },
    { key: 'in_progress', label: 'In progress', value: inProgress },
    { key: 'completed', label: 'Completed', value: completed },
    { key: 'overdue', label: 'Overdue', value: overdue },
  ]

  const enriched = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })

  return {
    rows: enriched.map((row) => stripPrivateReportKeys(row, [
      '_order_from_id',
      '_order_to_id',
      '_plant_id',
      '_equipment_id',
      '_created_by',
      '_reported_by',
      '_assignee_ids',
      '_overdue',
    ])),
    kpis,
    status_counts: tallyStatusCounts(rows),
  }
}

async function buildMeterReadingReport(orgId, filters) {
  const readings = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('equipment_meter_readings')
      .select('id, equipment_id, reading, reading_at, is_reset, cycle_offset, logged_by, logged_by_name, logged_by_department, logged_by_designation, created_at')
      .eq('org_id', orgId)
    if (filters.dateFrom) query = query.gte('reading_at', `${filters.dateFrom}T00:00:00.000Z`)
    if (filters.dateTo) query = query.lte('reading_at', `${filters.dateTo}T23:59:59.999Z`)
    return query.order('reading_at', { ascending: false })
  })

  const eqIds = readings.map((row) => row.equipment_id)
  const eqMap = await fetchByIds('equipment', 'id, name, code, location_id, area_id, department_id', eqIds)
  const areaIds = [...eqMap.values()].map((row) => row.area_id)
  const locIds = [...eqMap.values()].map((row) => row.location_id)
  const [areaMap, locMap, valuesByEquipment] = await Promise.all([
    fetchByIds('areas', 'id, name, location_id', areaIds),
    fetchByIds('org_locations', 'id, name', locIds),
    loadEquipmentValuesByIds(orgId, [...eqMap.keys()]),
  ])

  const rows = readings.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const area = equipment?.area_id ? areaMap.get(equipment.area_id) : null
    const plantId = equipment?.location_id || area?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    return {
      id: row.id,
      reading_at: row.reading_at || '',
      reading: row.reading ?? '',
      cumulative_reading: cumulativeFromOffset(row.cycle_offset, row.reading) ?? '',
      is_reset: row.is_reset ? 'Yes' : 'No',
      equipment: equipment?.name || '',
      equipment_code: equipment?.code || '',
      plant: plant?.name || '',
      logged_by: row.logged_by_name || '',
      logged_by_department: row.logged_by_department || '',
      logged_by_designation: row.logged_by_designation || '',
      _plant_id: plantId,
      _equipment_id: equipment?.id || null,
      _created_by: row.logged_by || null,
    }
  }).filter((row) => {
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (filters.createdBy && row._created_by !== filters.createdBy) return false
    if (!filters.search) return true
    return [
      row.equipment,
      row.equipment_code,
      row.plant,
      row.logged_by,
      row.reading,
      row.cumulative_reading,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const assetCount = new Set(rows.map((row) => row._equipment_id).filter(Boolean)).size
  const enriched = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })
  return {
    rows: enriched.map((row) => stripPrivateReportKeys(row, [
      '_plant_id',
      '_equipment_id',
      '_created_by',
    ])),
    kpis: [
      { key: 'total', label: 'Readings', value: rows.length },
      { key: 'open', label: 'Assets', value: assetCount },
    ],
  }
}

async function buildTaskSummaryReport(orgId, filters, now) {
  const tasks = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('tasks')
      .select(`
        id, task_number, title, task_type, status_id, priority_id, category_id,
        vendor_id, start_date, due_date, completed_at, department_id, location_id,
        parent_recurring_id, created_at,
        status:status_id (id, name, is_terminal),
        priority:priority_id (id, name),
        category:category_id (id, name),
        vendor:vendor_id (id, name),
        department:department_id (id, name),
        location:location_id (id, name),
        task_assignees (employee_id, employee:employee_id (id, name))
      `)
      .eq('org_id', orgId)
      .eq('is_recurrence_template', false)
    if (filters.locationId) query = query.eq('location_id', filters.locationId)
    if (filters.orderFromId) query = query.eq('department_id', filters.orderFromId)
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
    if (filters.status) query = query.eq('status_id', filters.status)
    if (filters.priority) query = query.eq('priority_id', filters.priority)
    return query.order('created_at', { ascending: false })
  })

  const dated = tasks.filter((row) => dayInRange(row.created_at, filters.dateFrom, filters.dateTo))

  const mapped = dated.map((row) => {
    const status = row.status || null
    const bucket = classifyTaskBucket(status)
    const overdue = isTaskOverdue(row, status, now)
    const assignees = (row.task_assignees || [])
      .map((item) => item.employee?.name || '')
      .filter(Boolean)
    const assigneeIds = (row.task_assignees || []).map((item) => item.employee_id).filter(Boolean)
    const isRecurringInstance = row.task_type === 'recurring' || Boolean(row.parent_recurring_id)

    return {
      id: row.id,
      task_number: row.task_number || '',
      title: row.title || '',
      category: row.category?.name || '',
      priority: row.priority?.name || '',
      status: status?.name || '',
      assignees: assignees.join(', '),
      department: row.department?.name || '',
      location: row.location?.name || '',
      task_type: taskTypeLabel(isRecurringInstance ? 'recurring' : 'one_time'),
      start_date: row.start_date || '',
      due_date: row.due_date || '',
      completed_at: row.completed_at ? formatDisplayDateTime(row.completed_at) : '',
      vendor: row.vendor?.name || '',
      bucket,
      is_overdue: overdue,
      is_terminal: Boolean(status?.is_terminal),
      status_name: status?.name || '',
      _assignee_ids: assigneeIds,
      _is_recurring: isRecurringInstance,
      _category_id: row.category_id || null,
      _priority_id: row.priority_id || null,
      _status_id: row.status_id || null,
      _department_id: row.department_id || null,
      _location_id: row.location_id || null,
    }
  }).filter((row) => {
    if (filters.taskType === 'recurring' && !row._is_recurring) return false
    if (filters.taskType === 'one_time' && row._is_recurring) return false
    if (filters.assignedTo && !(row._assignee_ids || []).includes(filters.assignedTo)) return false
    if (filters.overdueStatus === 'overdue' && !row.is_overdue) return false
    if (filters.overdueStatus === 'not_overdue' && row.is_overdue) return false
    if (!filters.search) return true
    return [
      row.task_number,
      row.title,
      row.category,
      row.priority,
      row.status,
      row.assignees,
      row.department,
      row.location,
      row.task_type,
      row.vendor,
    ].some((value) => matchesSearch(value, filters.search))
  })

  return {
    rows: mapped.map((row) => stripPrivateReportKeys(row, [
      'bucket',
      'is_overdue',
      'is_terminal',
      'status_name',
      '_assignee_ids',
      '_is_recurring',
      '_category_id',
      '_priority_id',
      '_status_id',
      '_department_id',
      '_location_id',
    ])),
    kpis: buildTaskSummaryKpis(mapped, now),
    charts: {
      by_status: taskChartCountsByKey(mapped, (row) => row.status || '—'),
      by_priority: taskChartCountsByKey(mapped, (row) => row.priority || '—'),
    },
    notes: [
      'Date basis: Task Creation Date.',
      'Recurrence templates are excluded; generated instances (parent_recurring_id) are included as Recurring.',
      'Status buckets use task_statuses (is_terminal). Cancelled/archived-like terminal statuses are not counted as Completed.',
    ],
  }
}

async function buildTaskReport(orgId, filters) {
  const tasks = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('tasks')
      .select(`
        id, task_number, title, short_description, task_type, status_id, priority_id, category_id,
        vendor_id, start_date, due_date, department_id, location_id, created_by_profile_id, created_at,
        status:status_id (id, name),
        priority:priority_id (id, name),
        category:category_id (id, name),
        vendor:vendor_id (id, name),
        department:department_id (id, name),
        location:location_id (id, name),
        creator:created_by_profile_id (id, full_name),
        task_assignees (employee_id, employee:employee_id (id, name))
      `)
      .eq('org_id', orgId)
      .eq('is_recurrence_template', false)
    if (filters.dateFrom) query = query.gte('created_at', `${filters.dateFrom}T00:00:00.000Z`)
    if (filters.dateTo) query = query.lte('created_at', `${filters.dateTo}T23:59:59.999Z`)
    if (filters.locationId) query = query.eq('location_id', filters.locationId)
    return query.order('created_at', { ascending: false })
  })

  const rows = tasks.map((row) => {
    const assignees = (row.task_assignees || [])
      .map((item) => item.employee?.name || '')
      .filter(Boolean)
    const assigneeIds = (row.task_assignees || []).map((item) => item.employee_id).filter(Boolean)
    return {
      id: row.id,
      task_number: row.task_number || '',
      title: row.title || '',
      status: row.status?.name || '',
      priority: row.priority?.name || '',
      category: row.category?.name || '',
      task_type: row.task_type || '',
      plant: row.location?.name || '',
      department: row.department?.name || '',
      assignees: assignees.join(', '),
      due_date: row.due_date || '',
      start_date: row.start_date || '',
      created_by: row.creator?.full_name || '',
      short_description: plainTextFromRich(row.short_description),
      vendor: row.vendor?.name || '',
      _plant_id: row.location_id || null,
      _created_by: row.created_by_profile_id || null,
      _assignee_ids: assigneeIds,
      _status_id: row.status_id || null,
      _priority_name: row.priority?.name || '',
    }
  }).filter((row) => {
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.createdBy && row._created_by !== filters.createdBy) return false
    if (filters.assignedTo && !row._assignee_ids.includes(filters.assignedTo)) return false
    if (filters.priority && !sameText(row._priority_name, filters.priority) && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row._status_id !== filters.status && !sameText(row.status, filters.status)) return false
    if (!filters.search) return true
    return [
      row.task_number,
      row.title,
      row.status,
      row.priority,
      row.category,
      row.plant,
      row.department,
      row.assignees,
      row.short_description,
      row.vendor,
    ].some((value) => matchesSearch(value, filters.search))
  })

  return {
    rows: rows.map(({ _plant_id, _created_by, _assignee_ids, _status_id, _priority_name, ...row }) => row),
    kpis: [
      { key: 'total', label: 'Tasks', value: rows.length },
      { key: 'open', label: 'With due date', value: rows.filter((row) => row.due_date).length },
      { key: 'completed', label: 'Assigned', value: rows.filter((row) => row.assignees).length },
    ],
  }
}

async function buildVendorActivityReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const companyCurrency = await loadOrgCurrency(orgId)

  const vendors = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('vendors')
      .select('id, vendor_code, name, contact_person, mobile, email, is_active, created_at')
      .eq('org_id', orgId)
    if (filters.vendorId) query = query.eq('id', filters.vendorId)
    if (filters.vendorActive === 'active') query = query.eq('is_active', true)
    if (filters.vendorActive === 'inactive') query = query.eq('is_active', false)
    return query.order('name', { ascending: true })
  })

  const workOrders = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(`${WO_PREBUILT_SELECT}, vendor_id, vendor_currency`)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      .not('vendor_id', 'is', null)
    if (filters.vendorId) query = query.eq('vendor_id', filters.vendorId)
    if (filters.locationId) query = query.eq('assigned_location_id', filters.locationId)
    if (filters.orderFromId) query = query.eq('assigned_department_id', filters.orderFromId)
    if (filters.status) query = query.eq('status', filters.status)
    return query.order('created_at', { ascending: false })
  })

  const datedWos = workOrders.filter((row) => {
    if (!dayInRange(row.created_at, filters.dateFrom, filters.dateTo)) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    return true
  })

  const wosByVendor = new Map()
  for (const row of datedWos) {
    if (!row.vendor_id) continue
    if (!wosByVendor.has(row.vendor_id)) wosByVendor.set(row.vendor_id, [])
    wosByVendor.get(row.vendor_id).push({
      ...row,
      vendor_currency: resolveVendorCurrency(row.vendor_currency, companyCurrency),
    })
  }

  const hasWoScopedFilters = Boolean(
    filters.locationId
    || filters.orderFromId
    || filters.status
    || filters.priority,
  )

  const statusPhaseCounts = new Map()
  for (const row of datedWos) {
    const phase = phaseForStatus(row.status, phaseMap)
    const label = phase === 'in_progress' || phase === 'waiting'
      ? 'In Progress'
      : phase === 'done' || phase === 'closed'
        ? (String(row.status).toLowerCase() === 'cancelled' ? 'Cancelled' : 'Completed')
        : 'Open'
    statusPhaseCounts.set(label, (statusPhaseCounts.get(label) || 0) + 1)
  }

  const mapped = vendors.map((vendor) => {
    const vendorWos = wosByVendor.get(vendor.id) || []
    if (hasWoScopedFilters && !vendorWos.length) return null

    const tallies = tallyVendorActivity(vendorWos, phaseMap)
    return {
      id: vendor.id,
      vendor_name: vendor.name || '',
      vendor_code: vendor.vendor_code || '',
      contact_person: vendor.contact_person || '',
      phone: vendor.mobile || '',
      email: vendor.email || '',
      vendor_status: vendor.is_active === false ? 'Inactive' : 'Active',
      total_work_orders: tallies.total_work_orders,
      open_work_orders: tallies.open_work_orders,
      completed_work_orders: tallies.completed_work_orders,
      recorded_expenses: tallies.recorded_expense_display,
      currency: tallies.expenses.length === 1
        ? tallies.primary_currency
        : (tallies.expenses.map((row) => row.currency).join(', ') || '—'),
      last_work_order_date: tallies.last_work_order_at
        ? formatDisplayDateTime(tallies.last_work_order_at)
        : '',
      _is_active: vendor.is_active !== false,
      _expenses: tallies.expenses,
    }
  }).filter(Boolean)

  const filtered = mapped.filter((row) => {
    if (!filters.search) return true
    return [
      row.vendor_name,
      row.vendor_code,
      row.contact_person,
      row.phone,
      row.email,
      row.vendor_status,
    ].some((value) => matchesSearch(value, filters.search))
  })

  filtered.sort((a, b) => (
    (Number(b.total_work_orders) || 0) - (Number(a.total_work_orders) || 0)
    || String(a.vendor_name).localeCompare(String(b.vendor_name))
  ))

  const { kpis, by_currency: byCurrency } = buildVendorActivityKpis(filtered, datedWos.length)
  const charts = {
    by_vendor: workOrdersByVendorBars(filtered),
    by_wo_status: [...statusPhaseCounts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  }
  const expenseBars = expenseBarsByVendor(filtered)
  if (expenseBars.length) charts.by_expense = expenseBars

  return {
    rows: filtered.map((row) => stripPrivateReportKeys(row, ['_is_active', '_expenses'])),
    kpis: kpis.map((kpi) => (
      kpi.key === 'recorded_expense' && kpi.display != null
        ? { ...kpi, value: kpi.display }
        : kpi
    )),
    charts,
    notes: [
      'Date basis: Work Order Creation Date (vendor activity period).',
      'Work orders without a linked vendor are excluded from vendor counts.',
      'Recorded expenses use vendor_expense only; currencies are never converted or summed together.',
      byCurrency.length > 1
        ? `Expenses span ${byCurrency.map((row) => row.currency).join(', ')}.`
        : null,
    ].filter(Boolean),
  }
}

async function buildSupportTicketSummaryReport(orgId, filters, now) {
  const tickets = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('support_tickets')
      .select(`
        id, ticket_number, subject, category, priority, status,
        created_by, created_by_name, assignee_name,
        first_response_at, resolved_at, closed_at,
        sla_due_at, first_response_due_at, sla_paused_at,
        created_at, updated_at
      `)
      .eq('org_id', orgId)
    if (filters.status) query = query.eq('status', filters.status)
    if (filters.priority) query = query.eq('priority', filters.priority)
    if (filters.categoryId || filters.category) {
      query = query.eq('category', filters.categoryId || filters.category)
    }
    if (filters.reportedBy) query = query.eq('created_by', filters.reportedBy)
    const assigneeFilter = filters.assigneeName || filters.assignedTo
    if (assigneeFilter) query = query.eq('assignee_name', assigneeFilter)
    return query.order('created_at', { ascending: false })
  })

  const dated = tickets.filter((row) => dayInRange(row.created_at, filters.dateFrom, filters.dateTo))

  const mapped = dated.map((row) => {
    const sla = evaluateTicketSla(row, now)
    const overdue = isTicketOverdue(row, now)
    return {
      id: row.id,
      ticket_number: row.ticket_number || '',
      subject: row.subject || '',
      category: row.category || '',
      priority: supportPriorityLabel(row.priority),
      status: supportStatusLabel(row.status),
      requester: row.created_by_name || '',
      assignee: row.assignee_name || '',
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      first_response_at: row.first_response_at ? formatDisplayDateTime(row.first_response_at) : '',
      resolved_at: row.resolved_at ? formatDisplayDateTime(row.resolved_at) : '',
      closed_at: row.closed_at ? formatDisplayDateTime(row.closed_at) : '',
      response_sla: sla.response?.label || '—',
      resolution_sla: sla.resolution?.label || '—',
      sla_status: slaStatusLabel(sla.sla_status),
      resolution_time: resolutionTimeLabel(row),
      status_key: row.status,
      priority_key: row.priority,
      sla_status_key: sla.sla_status,
      response_breached: sla.response_breached,
      resolution_breached: sla.resolution_breached,
      is_overdue: overdue,
      _created_at: row.created_at || '',
      _created_by: row.created_by || null,
      _assignee_name: row.assignee_name || null,
      _category: row.category || null,
    }
  })

  const filtered = mapped.filter((row) => {
    if (filters.slaStatus && row.sla_status_key !== filters.slaStatus) return false
    if (filters.resolutionStatus === 'open' && !ACTIVE_TICKET_STATUSES.includes(row.status_key)) return false
    if (filters.resolutionStatus === 'resolved' && row.status_key !== 'resolved') return false
    if (filters.resolutionStatus === 'closed' && row.status_key !== 'closed') return false
    if (!filters.search) return true
    return [
      row.ticket_number,
      row.subject,
      row.category,
      row.priority,
      row.status,
      row.requester,
      row.assignee,
      row.sla_status,
    ].some((value) => matchesSearch(value, filters.search))
  })

  filtered.sort((a, b) => String(b._created_at).localeCompare(String(a._created_at))
    || String(a.ticket_number).localeCompare(String(b.ticket_number)))

  const kpis = buildSupportTicketSummaryKpis(filtered, now)
  const charts = {
    by_status: supportChartCountsByKey(filtered, (row) => row.status),
    by_priority: supportChartCountsByKey(filtered, (row) => row.priority),
    by_sla: slaPerformanceChart(filtered),
  }

  return {
    rows: filtered.map((row) => stripPrivateReportKeys(row, [
      'status_key',
      'priority_key',
      'sla_status_key',
      'response_breached',
      'resolution_breached',
      'is_overdue',
      '_created_at',
      '_created_by',
      '_assignee_name',
      '_category',
    ])),
    kpis,
    charts,
    notes: [
      'Date basis: Ticket Created Date.',
      'SLA uses stored first_response_due_at / sla_due_at clocks (same rules as Support Center).',
      'Response SLA Breached and Resolution SLA Breached are counted separately.',
      'Tickets without applicable SLA clocks are SLA Not Applicable (not treated as compliant).',
      'Department and location are not stored on support tickets and are omitted.',
    ],
  }
}

async function loadWarrantyDocumentCounts(orgId, warrantyIds) {
  const counts = new Map()
  const unique = [...new Set((warrantyIds || []).filter(Boolean))]
  if (!unique.length) return counts
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('warranty_documents')
      .select('warranty_id')
      .eq('org_id', orgId)
      .in('warranty_id', chunk)
    if (error) throw error
    for (const row of data || []) {
      counts.set(row.warranty_id, (counts.get(row.warranty_id) || 0) + 1)
    }
  }
  return counts
}

async function buildWarrantyExpiryReport(orgId, filters, now) {
  const warranties = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('warranties')
      .select(`
        id, serial_number, make, vendor, vendor_id, warranty_start, warranty_end,
        warranty_period_months, created_at,
        vendor_record:vendor_id (id, name),
        warranty_items (
          id, product_name, model_part_no, equipment_id, warranty_start, warranty_end,
          equipment:equipment_id (id, name, code, location_id, department_id)
        )
      `)
      .eq('org_id', orgId)
    if (filters.vendorId) query = query.eq('vendor_id', filters.vendorId)
    return query.order('warranty_end', { ascending: true })
  })

  const docCounts = await loadWarrantyDocumentCounts(orgId, warranties.map((row) => row.id))

  const mapped = warranties.map((row) => {
    const items = [...(row.warranty_items || [])].sort((a, b) => (a.line_number || 0) - (b.line_number || 0))
    const equipmentNames = []
    const assetCodes = []
    const locationIds = new Set()
    const departmentIds = new Set()
    const equipmentIds = new Set()
    for (const item of items) {
      const eq = item.equipment
      if (eq?.name) equipmentNames.push(eq.name)
      if (eq?.code) assetCodes.push(eq.code)
      if (eq?.location_id) locationIds.add(eq.location_id)
      if (eq?.department_id) departmentIds.add(eq.department_id)
      if (item.equipment_id) equipmentIds.add(item.equipment_id)
    }
    const coverageItems = items
      .map((item) => [item.product_name, item.model_part_no].filter(Boolean).join(' / '))
      .filter(Boolean)

    const coverageKey = classifyWarrantyCoverage(row, now)
    const remaining = remainingDaysUntil(row.warranty_end, now)
    const docCount = docCounts.get(row.id) || 0

    return {
      id: row.id,
      serial_number: row.serial_number || '',
      title: row.make || '',
      equipment: [...new Set(equipmentNames)].join(', '),
      asset_code: [...new Set(assetCodes)].join(', '),
      vendor: row.vendor_record?.name || row.vendor || '',
      warranty_start: row.warranty_start || '',
      warranty_end: row.warranty_end || '',
      remaining_days: formatRemainingDays(remaining),
      status: coverageLabel(coverageKey),
      coverage_items: coverageItems.join('; '),
      documents: docCount > 0 ? `Yes (${docCount})` : 'No',
      coverage_key: coverageKey,
      remaining_days_raw: remaining,
      warranty_end_raw: row.warranty_end || '',
      _vendor_id: row.vendor_id || null,
      _equipment_ids: [...equipmentIds],
      _location_ids: [...locationIds],
      _department_ids: [...departmentIds],
    }
  }).filter((row) => {
    const statusFilter = filters.warrantyStatus || filters.status || null
    // Incomplete warranties have no coverage end — include only when explicitly filtered.
    if (!row.warranty_end_raw) {
      if (statusFilter !== 'incomplete') return false
    } else if (!dayInRange(row.warranty_end_raw, filters.dateFrom, filters.dateTo)) {
      return false
    }
    if (filters.locationId && !(row._location_ids || []).includes(filters.locationId)) return false
    if (filters.orderFromId && !(row._department_ids || []).includes(filters.orderFromId)) return false
    if (filters.equipmentId && !(row._equipment_ids || []).includes(filters.equipmentId)) return false
    if (filters.vendorId && row._vendor_id !== filters.vendorId) return false
    if (statusFilter && row.coverage_key !== statusFilter) return false
    if (filters.expiryPeriod && !matchesExpiryPeriodFilter(row.remaining_days_raw, filters.expiryPeriod)) return false
    if (!filters.search) return true
    return [
      row.serial_number,
      row.title,
      row.equipment,
      row.asset_code,
      row.vendor,
      row.status,
      row.coverage_items,
    ].some((value) => matchesSearch(value, filters.search))
  })

  return {
    rows: mapped.map((row) => stripPrivateReportKeys(row, [
      'coverage_key',
      'remaining_days_raw',
      'warranty_end_raw',
      '_vendor_id',
      '_equipment_ids',
      '_location_ids',
      '_department_ids',
    ])),
    kpis: buildWarrantyExpiryKpis(mapped),
    charts: {
      by_status: warrantyChartCountsByKey(mapped, (row) => row.status || '—'),
      by_expiry_month: upcomingExpiryByMonth(mapped),
    },
    notes: [
      'Date basis: Coverage End Date.',
      'Expiring Soon uses the application 30-day warranty window (same as Warranty Manager).',
      'Each row is one warranty; item/equipment details are rolled up to avoid duplicate KPI counts.',
      'Document column shows availability count only (no private URLs).',
    ],
  }
}

async function buildWarrantyReport(orgId, filters, now) {
  const warranties = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('warranties')
      .select('id, serial_number, make, vendor, warranty_start, warranty_end, warranty_period_months, po_number, invoice_number, contact_name, contact_phone, contact_email, created_at')
      .eq('org_id', orgId)
    if (filters.dateFrom) query = query.gte('created_at', `${filters.dateFrom}T00:00:00.000Z`)
    if (filters.dateTo) query = query.lte('created_at', `${filters.dateTo}T23:59:59.999Z`)
    return query.order('created_at', { ascending: false })
  })

  const rows = warranties.map((row) => {
    const end = row.warranty_end ? new Date(row.warranty_end) : null
    const hasEnd = end && !Number.isNaN(end.getTime())
    const status = hasEnd && end >= now ? 'Active' : 'Out of warranty'
    return {
      id: row.id,
      serial_number: row.serial_number || '',
      make: row.make || '',
      vendor: row.vendor || '',
      warranty_start: row.warranty_start || '',
      warranty_end: row.warranty_end || '',
      warranty_period_months: row.warranty_period_months ?? '',
      po_number: row.po_number || '',
      invoice_number: row.invoice_number || '',
      contact_name: row.contact_name || '',
      contact_phone: row.contact_phone || '',
      contact_email: row.contact_email || '',
      status,
    }
  }).filter((row) => {
    if (filters.status && !sameText(row.status, filters.status)) return false
    if (!filters.search) return true
    return [
      row.serial_number,
      row.make,
      row.vendor,
      row.po_number,
      row.invoice_number,
      row.contact_name,
      row.status,
    ].some((value) => matchesSearch(value, filters.search))
  })

  return {
    rows,
    kpis: [
      { key: 'total', label: 'Warranties', value: rows.length },
      { key: 'open', label: 'Active', value: rows.filter((row) => row.status === 'Active').length },
      { key: 'overdue', label: 'Out of warranty', value: rows.filter((row) => row.status === 'Out of warranty').length },
    ],
  }
}

async function buildEquipmentReport(orgId, filters) {
  const assets = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('equipment')
      .select('id, name, code, location_id, area_id, department_id, reading_required, last_meter_reading, meter_reading_offset, last_meter_reading_at, is_active, created_at')
      .eq('org_id', orgId)
    if (filters.locationId) query = query.eq('location_id', filters.locationId)
    if (filters.dateFrom) query = query.gte('created_at', `${filters.dateFrom}T00:00:00.000Z`)
    if (filters.dateTo) query = query.lte('created_at', `${filters.dateTo}T23:59:59.999Z`)
    return query.order('name', { ascending: true })
  })

  const locIds = assets.map((row) => row.location_id)
  const deptIds = assets.map((row) => row.department_id)
  const [locMap, deptMap, valuesByEquipment] = await Promise.all([
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    loadEquipmentValuesByIds(orgId, assets.map((row) => row.id)),
  ])

  const rows = assets.map((row) => ({
    id: row.id,
    code: row.code || '',
    name: row.name || '',
    plant: row.location_id ? (locMap.get(row.location_id)?.name || '') : '',
    department: row.department_id ? (deptMap.get(row.department_id)?.name || '') : '',
    reading_required: row.reading_required ? 'Yes' : 'No',
    last_meter_reading: row.last_meter_reading ?? '',
    cumulative_reading: row.last_meter_reading == null
      ? ''
      : (cumulativeFromOffset(row.meter_reading_offset, row.last_meter_reading) ?? ''),
    last_meter_reading_at: row.last_meter_reading_at || '',
    is_active: row.is_active === false ? 'No' : 'Yes',
    created_at: row.created_at || '',
    _plant_id: row.location_id || null,
    _equipment_id: row.id,
  })).filter((row) => {
    if (filters.locationId && row._plant_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (!filters.search) return true
    return [
      row.code,
      row.name,
      row.plant,
      row.department,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const enriched = await enrichRowsWithCatalogParents(orgId, rows, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })

  return {
    rows: enriched.map((row) => stripPrivateReportKeys(row, ['_plant_id', '_equipment_id'])),
    kpis: [
      { key: 'total', label: 'Assets', value: rows.length },
      { key: 'open', label: 'Meter required', value: rows.filter((row) => row.reading_required === 'Yes').length },
      { key: 'completed', label: 'Active', value: rows.filter((row) => row.is_active === 'Yes').length },
    ],
  }
}

const WO_PREBUILT_SELECT = [
  WO_SELECT,
  'is_breakdown',
  'planned_duration_hours',
  'work_duration_hours',
  'verified_at',
  'closed_at',
].join(', ')

const SOURCE_TYPE_FILTER_MAP = {
  approved_work_request: ['approved_work_request', 'breakdown'],
  preventive_maintenance: ['preventive_maintenance'],
  manual: ['manual'],
  user_self_request: ['user_self_request'],
  breakdown: ['breakdown'],
}

async function loadWoPhaseMap(orgId) {
  try {
    const module = await getStatusFilterModule(orgId, 'work_order')
    return module?.mapping_by_status && typeof module.mapping_by_status === 'object'
      ? module.mapping_by_status
      : {}
  } catch {
    return {}
  }
}

async function loadWorkOrdersForPrebuilt(orgId, { locationId } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_PREBUILT_SELECT)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      // SCWO / PM scheduled work orders belong in Preventive Maintenance reports only.
      .neq('source_type', 'preventive_maintenance')
    if (locationId) query = query.eq('assigned_location_id', locationId)
    return query.order('created_at', { ascending: false })
  })
}

function dayInRange(iso, dateFrom, dateTo) {
  if (!iso || !dateFrom || !dateTo) return false
  const day = String(iso).slice(0, 10)
  return day >= dateFrom && day <= dateTo
}

function woDateForBasis(row, basis) {
  if (basis === 'completion') return completionTimestamp(row)
  if (basis === 'due') return dueTimestamp(row)
  if (basis === 'breakdown') return row.breakdown_start_at || row.created_at
  return row.created_at
}

async function mapPrebuiltWorkOrderRows(orgId, workOrders, phaseMap, now) {
  const enriched = await enrichWorkOrders(orgId, workOrders)
  const eqIds = workOrders.map((row) => row.equipment_id)
  const eqMap = await fetchByIds('equipment', 'id, name, code, area_id, location_id', eqIds)

  return enriched.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const completedAt = completionTimestamp(row)
    const dueAt = dueTimestamp(row)
    const phase = phaseForStatus(row.status, phaseMap)
    const daysOutstanding = agingDaysFrom(row.created_at, now)
    const bucket = agingBucketForDays(daysOutstanding)
    const classification = classifyCompletion(row)
    const actualDuration = row.work_duration_hours != null && row.work_duration_hours !== ''
      ? row.work_duration_hours
      : null
    const breakdownHours = row.breakdown_duration_hours != null && row.breakdown_duration_hours !== ''
      ? row.breakdown_duration_hours
      : null

    return {
      id: row.id,
      wo_number: row.wo_number || displayWorkOrderNumber(row),
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      created_at_raw: row.created_at || '',
      source: SOURCE_LABELS[row.source_type] || row.source_type || '',
      source_type: row.source_type || '',
      equipment: row.equipment || '',
      asset_code: equipment?.code || '',
      short_description: plainTextFromRich(row.short_description),
      department: row.department || '',
      plant: row.plant || '',
      assignees: row.assignees || '',
      priority: row.priority || '',
      status: row.status || '',
      phase,
      planned_start_at: row.planned_start_at ? formatDisplayDateTime(row.planned_start_at) : '',
      planned_end_at: row.planned_end_at ? formatDisplayDateTime(row.planned_end_at) : '',
      work_start_at: row.work_start_at ? formatDisplayDateTime(row.work_start_at) : '',
      work_end_at: row.work_end_at ? formatDisplayDateTime(row.work_end_at) : '',
      completion_date: completedAt ? formatDisplayDateTime(completedAt) : '',
      completion_date_raw: completedAt || '',
      due_at: dueAt ? formatDisplayDateTime(dueAt) : '',
      due_at_raw: dueAt || '',
      is_breakdown: row.is_breakdown ? 'Yes' : 'No',
      days_outstanding: daysOutstanding,
      aging_bucket: bucket?.label || '',
      aging_bucket_id: bucket?.id || '',
      planned_duration_hours: row.planned_duration_hours ?? '',
      actual_duration: actualDuration == null ? '—' : actualDuration,
      completion_classification: classification === 'on_time'
        ? 'On Time'
        : classification === 'late'
          ? 'Late'
          : classification === 'no_due_date'
            ? 'No Due Date'
            : '',
      completion_classification_key: classification || '',
      breakdown_date: (row.breakdown_start_at || row.created_at)
        ? formatCalendarDate(String(row.breakdown_start_at || row.created_at).slice(0, 10))
        : '',
      breakdown_start_at: row.breakdown_start_at ? formatDisplayDateTime(row.breakdown_start_at) : '',
      breakdown_end_at: row.breakdown_end_at ? formatDisplayDateTime(row.breakdown_end_at) : '',
      breakdown_hours: breakdownHours == null ? '—' : breakdownHours,
      breakdown_hours_raw: breakdownHours,
      root_cause: plainTextFromRich(row.root_cause),
      action_taken: plainTextFromRich(row.action_taken),
      work_center: row.work_center || '',
      planned_end_at_raw: row.planned_end_at || null,
      scheduled_at: row.scheduled_at || null,
      planned_start_at_raw: row.planned_start_at || null,
      work_end_at_raw: row.work_end_at || null,
      closed_at: row.closed_at || null,
      verified_at: row.verified_at || null,
      _location_id: row.assigned_location_id || null,
      _department_id: row.assigned_department_id || null,
      _equipment_id: row.equipment_id || null,
      _area_id: equipment?.area_id || null,
      _assignee_ids: row.assignee_ids || [],
      _is_breakdown: Boolean(row.is_breakdown),
      _ongoing: Boolean(row.breakdown_start_at && !row.breakdown_end_at),
      equipment_id: row.equipment_id || null,
    }
  })
}

function filterPrebuiltWorkOrderRows(rows, filters, { requireBacklog = false, requireBreakdown = false } = {}) {
  return rows.filter((row) => {
    if (requireBacklog && !isBacklogPhase(row.phase)) return false
    if (requireBreakdown && !row._is_breakdown) return false
    if (filters.orderFromId && row._department_id !== filters.orderFromId) return false
    if (filters.locationId && row._location_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.areaId && row._area_id !== filters.areaId) return false
    if (filters.workCenter && !sameText(row.work_center, filters.workCenter)) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.sourceType) {
      const allowed = SOURCE_TYPE_FILTER_MAP[filters.sourceType] || [filters.sourceType]
      if (!allowed.includes(row.source_type)) return false
    }
    if (filters.assignedTo && !(row._assignee_ids || []).includes(filters.assignedTo)) return false
    if (!matchesBreakdownFilter(row._is_breakdown, filters.isBreakdown)) return false
    if (filters.agingBucket && row.aging_bucket_id !== filters.agingBucket) return false
    if (filters.completionClassification) {
      const wanted = String(filters.completionClassification).toLowerCase()
      const key = String(row.completion_classification_key || '').toLowerCase()
      if (wanted === 'on_time' || wanted === 'on-time') {
        if (key !== 'on_time') return false
      } else if (wanted === 'late') {
        if (key !== 'late') return false
      } else if (wanted === 'no_due_date' || wanted === 'no-due-date') {
        if (key !== 'no_due_date') return false
      }
    }
    if (!filters.search) return true
    return [
      row.wo_number,
      row.short_description,
      row.equipment,
      row.department,
      row.plant,
      row.assignees,
      row.priority,
      row.status,
      row.source,
    ].some((value) => matchesSearch(value, filters.search))
  })
}

function publicWoPrebuiltRows(rows, extraKeep = []) {
  const strip = [
    '_location_id',
    '_department_id',
    '_equipment_id',
    '_area_id',
    '_assignee_ids',
    '_is_breakdown',
    '_ongoing',
    'created_at_raw',
    'completion_date_raw',
    'due_at_raw',
    'aging_bucket_id',
    'completion_classification_key',
    'breakdown_hours_raw',
    'source_type',
    'phase',
    'planned_end_at_raw',
    'scheduled_at',
    'planned_start_at_raw',
    'work_end_at_raw',
    'closed_at',
    'verified_at',
    'equipment_id',
    'work_center',
  ].filter((key) => !extraKeep.includes(key))
  return rows.map((row) => stripPrivateReportKeys(row, strip))
}

async function buildWoSummaryReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const workOrders = await loadWorkOrdersForPrebuilt(orgId, { locationId: filters.locationId })
  const mapped = await mapPrebuiltWorkOrderRows(orgId, workOrders, phaseMap, now)
  const basis = filters.dateBasis || 'created'
  const byId = new Map(workOrders.map((row) => [row.id, row]))
  const dated = mapped.filter((row) => {
    const raw = byId.get(row.id) || {}
    return dayInRange(woDateForBasis({
      created_at: row.created_at_raw,
      closed_at: row.closed_at,
      verified_at: row.verified_at,
      work_end_at: row.work_end_at_raw,
      planned_end_at: row.planned_end_at_raw,
      scheduled_at: row.scheduled_at,
      planned_start_at: row.planned_start_at_raw,
      breakdown_start_at: raw.breakdown_start_at || null,
    }, basis), filters.dateFrom, filters.dateTo)
  })
  const rows = filterPrebuiltWorkOrderRows(dated, filters)
  return {
    rows: publicWoPrebuiltRows(rows),
    kpis: buildWoSummaryKpis(rows.map((row) => ({
      status: row.status,
      planned_end_at: row.due_at_raw,
      scheduled_at: row.scheduled_at,
      planned_start_at: row.planned_start_at_raw,
    })), phaseMap, now),
    charts: {
      by_status: woChartCountsByKey(rows, (row) => row.status || '—'),
      by_priority: woChartCountsByKey(rows, (row) => row.priority || '—'),
      by_department: woChartCountsByKey(rows, (row) => row.department || '—'),
      trend: trendByDay(rows, (row) => {
        const raw = byId.get(row.id) || {}
        return woDateForBasis({
          created_at: row.created_at_raw,
          closed_at: row.closed_at,
          verified_at: row.verified_at,
          work_end_at: row.work_end_at_raw,
          planned_end_at: row.planned_end_at_raw,
          scheduled_at: row.scheduled_at,
          planned_start_at: row.planned_start_at_raw,
          breakdown_start_at: raw.breakdown_start_at || null,
        }, basis)
      }),
    },
  }
}

async function buildWoBacklogAgingReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const workOrders = await loadWorkOrdersForPrebuilt(orgId, { locationId: filters.locationId })
  const mapped = await mapPrebuiltWorkOrderRows(orgId, workOrders, phaseMap, now)
  // Open backlog created in the selected period (waiting statuses remain backlog).
  const dated = mapped.filter((row) => isBacklogPhase(row.phase)
    && dayInRange(row.created_at_raw, filters.dateFrom, filters.dateTo))
  const rows = filterPrebuiltWorkOrderRows(dated, filters, { requireBacklog: true })
  return {
    rows: publicWoPrebuiltRows(rows),
    kpis: buildWoBacklogKpis(rows.map((row) => ({
      created_at: row.created_at_raw,
      days_outstanding: row.days_outstanding,
      priority: row.priority,
      planned_end_at: row.due_at_raw,
    })), now),
    charts: {
      by_aging_bucket: woChartCountsByKey(rows, (row) => row.aging_bucket || '—'),
      by_department: woChartCountsByKey(rows, (row) => row.department || '—'),
      by_priority: woChartCountsByKey(rows, (row) => row.priority || '—'),
    },
  }
}

async function buildWoCompletionReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const workOrders = await loadWorkOrdersForPrebuilt(orgId, { locationId: filters.locationId })
  const mapped = await mapPrebuiltWorkOrderRows(orgId, workOrders, phaseMap, now)
  const basis = filters.dateBasis || 'completion'
  const dated = mapped.filter((row) => {
    const raw = {
      created_at: row.created_at_raw,
      closed_at: row.closed_at,
      verified_at: row.verified_at,
      work_end_at: row.work_end_at_raw,
      planned_end_at: row.due_at_raw,
      scheduled_at: row.scheduled_at,
      planned_start_at: row.planned_start_at_raw,
    }
    if (basis === 'due') return dayInRange(dueTimestamp(raw), filters.dateFrom, filters.dateTo)
    if (basis === 'created') return dayInRange(row.created_at_raw, filters.dateFrom, filters.dateTo)
    return dayInRange(completionTimestamp(raw), filters.dateFrom, filters.dateTo)
  }).filter((row) => Boolean(row.completion_date_raw) || basis === 'due')
  const rows = filterPrebuiltWorkOrderRows(dated, filters)
  return {
    rows: publicWoPrebuiltRows(rows),
    kpis: buildWoCompletionKpis(rows.map((row) => ({
      closed_at: row.closed_at,
      verified_at: row.verified_at,
      work_end_at: row.work_end_at_raw,
      planned_end_at: row.due_at_raw,
      completion_classification: row.completion_classification_key,
    }))),
    charts: {
      completion_trend: trendByDay(rows, (row) => row.completion_date_raw),
      on_time_vs_late: woChartCountsByKey(
        rows.filter((row) => row.completion_classification_key === 'on_time' || row.completion_classification_key === 'late'),
        (row) => (row.completion_classification_key === 'on_time' ? 'On Time' : 'Late'),
      ),
      by_department: woChartCountsByKey(rows, (row) => row.department || '—'),
      by_priority: woChartCountsByKey(rows, (row) => row.priority || '—'),
    },
  }
}

const PM_PREBUILT_SELECT = [
  PM_REPORT_SELECT,
  'every_n',
  'grace_days',
  'generate_before_days',
  'last_generated_at',
  'last_generated_due_at',
  'working_shift',
  'estimated_duration_hours',
].join(', ')

async function loadPmPlansForPrebuilt(orgId, { locationId } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('pm_plans')
      .select(PM_PREBUILT_SELECT)
      .eq('org_id', orgId)
    if (locationId) query = query.eq('location_id', locationId)
    return query.order('next_due_at', { ascending: true, nullsFirst: false })
  })
}

async function loadLatestPmWorkOrdersByPlan(orgId, planIds) {
  const map = new Map()
  const unique = [...new Set((planIds || []).filter(Boolean))]
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('manual_work_orders')
      .select('id, wo_number, pm_plan_id, created_at, status, source_type')
      .eq('org_id', orgId)
      .eq('source_type', 'preventive_maintenance')
      .in('pm_plan_id', chunk)
      .order('created_at', { ascending: false })
    if (error) throw error
    for (const row of data || []) {
      if (!row.pm_plan_id || map.has(row.pm_plan_id)) continue
      map.set(row.pm_plan_id, row)
    }
  }
  return map
}

async function loadPmWorkOrdersForPrebuilt(orgId, { locationId } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_PREBUILT_SELECT)
      .eq('org_id', orgId)
      .eq('source_type', 'preventive_maintenance')
      .neq('status', 'draft')
    if (locationId) query = query.eq('assigned_location_id', locationId)
    return query.order('created_at', { ascending: false })
  })
}

async function loadPmAndBreakdownWorkOrders(orgId, { locationId } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_PREBUILT_SELECT)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      .or('source_type.eq.preventive_maintenance,is_breakdown.eq.true')
    if (locationId) query = query.eq('assigned_location_id', locationId)
    return query.order('created_at', { ascending: false })
  })
}

function filterPmPrebuiltRows(rows, filters) {
  return rows.filter((row) => {
    if (filters.orderFromId && row._department_id !== filters.orderFromId) return false
    if (filters.locationId && row._location_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.areaId && row._area_id !== filters.areaId) return false
    if (filters.activityTypeId && row._activity_type_id !== filters.activityTypeId) return false
    if (filters.scheduleType) {
      const wanted = String(filters.scheduleType).toLowerCase()
      const actual = String(row.schedule_type_key || row.schedule_type || '').toLowerCase()
      if (wanted === 'meter') {
        if (!['reading', 'meter', 'runtime'].includes(actual)) return false
      } else if (actual !== wanted) return false
    }
    if (filters.status && row.status !== filters.status) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.assignedTo && !(row._assignee_ids || []).includes(filters.assignedTo)) return false
    if (filters.pmPlanId && row._plan_id !== filters.pmPlanId) return false
    if (filters.complianceStatus) {
      const wanted = String(filters.complianceStatus).toLowerCase().replace(/-/g, '_')
      if (row.compliance_key !== wanted) return false
    }
    if (filters.sourceType) {
      const allowed = SOURCE_TYPE_FILTER_MAP[filters.sourceType] || [filters.sourceType]
      if (!allowed.includes(row.source_type)) return false
    }
    if (!filters.search) return true
    return [
      row.plan_number,
      row.name,
      row.wo_number,
      row.equipment,
      row.department,
      row.plant,
      row.activity_type,
      row.assignees,
      row.status,
    ].some((value) => matchesSearch(value, filters.search))
  })
}

async function buildPmScheduleDueReport(orgId, filters, now) {
  const plans = await loadPmPlansForPrebuilt(orgId, { locationId: filters.locationId })
  const planIds = plans.map((row) => row.id)
  const eqIds = plans.map((row) => row.equipment_id)
  const locIds = plans.map((row) => row.location_id)
  const areaIds = plans.map((row) => row.area_id)
  const deptIds = plans.map((row) => row.department_id)
  const activityIds = plans.map((row) => row.activity_type_id)

  const [eqMap, locMap, areaMap, deptMap, activityMap, techMap, latestWoMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id, last_meter_reading', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('areas', 'id, name, location_id', areaIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('pm_activity_types', 'id, name', activityIds),
    loadPmTechniciansByPlan(orgId, planIds),
    loadLatestPmWorkOrdersByPlan(orgId, planIds),
  ])

  const mapped = plans.map((row) => {
    const meta = unpackPmScheduleMeta(row)
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const area = row.area_id ? areaMap.get(row.area_id) : (equipment?.area_id ? areaMap.get(equipment.area_id) : null)
    const plantId = row.location_id || equipment?.location_id || area?.location_id || null
    const plant = plantId ? locMap.get(plantId) : null
    const department = row.department_id ? deptMap.get(row.department_id) : null
    const activity = row.activity_type_id ? activityMap.get(row.activity_type_id) : null
    const assignees = techMap.get(row.id) || []
    const latestWo = latestWoMap.get(row.id)
    const liveStatus = resolveLivePlanStatus(row, now)
    const bucket = classifyPmScheduleBucket({ ...row, status: liveStatus }, now)
    const dueInPeriod = pmDayInRange(row.next_due_at, filters.dateFrom, filters.dateTo)
    const lastReading = meta.last_reading ?? equipment?.last_meter_reading ?? null
    const nextMeter = nextDueMeterReading({ ...meta, last_reading: lastReading })

    return {
      id: row.id,
      plan_number: row.plan_number || '',
      name: row.name || '',
      activity_type: activity?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      asset_code: equipment?.code || '',
      department: department?.name || '',
      plant: plant?.name || '',
      area: area?.name || '',
      work_center: row.work_center || '',
      schedule_type: scheduleTypeLabel(row.schedule_type),
      schedule_type_key: row.schedule_type || '',
      frequency: formatPmFrequency(row, meta),
      next_due_at: row.next_due_at ? formatCalendarDate(String(row.next_due_at).slice(0, 10)) : '',
      next_due_at_raw: row.next_due_at || null,
      next_due_meter: nextMeter == null ? '—' : nextMeter,
      last_reading: lastReading == null ? '—' : lastReading,
      last_generated_wo: latestWo ? displayWorkOrderNumber(latestWo) : '',
      assignees: assignees.map((item) => item.name).filter(Boolean).join(', '),
      priority: row.priority || '',
      status: liveStatus || row.status || '',
      schedule_bucket: bucket,
      grace_days: row.grace_days,
      _location_id: plantId,
      _department_id: row.department_id || null,
      _equipment_id: row.equipment_id || null,
      _area_id: area?.id || row.area_id || null,
      _activity_type_id: row.activity_type_id || null,
      _assignee_ids: assignees.map((item) => item.id).filter(Boolean),
      _plan_id: row.id,
      _due_in_period: dueInPeriod,
    }
  })

  // Period view: plans with next due in range, or currently overdue (still open).
  const inScope = mapped.filter((row) => {
    if (row.status === 'inactive' && filters.status !== 'inactive') return false
    if (row._due_in_period) return true
    if (row.schedule_bucket === 'overdue') return true
    return false
  })
  const rows = filterPmPrebuiltRows(inScope, filters)

  const scopedPlanIds = new Set(rows.map((row) => row._plan_id).filter(Boolean))
  const completedWos = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select('id, pm_plan_id, closed_at, verified_at, work_end_at, status, assigned_location_id')
      .eq('org_id', orgId)
      .eq('source_type', 'preventive_maintenance')
      .neq('status', 'draft')
      .in('status', ['completed', 'verified', 'closed'])
    if (filters.locationId) query = query.eq('assigned_location_id', filters.locationId)
    return query
  })
  const completedWoCount = completedWos.filter((row) => {
    const doneAt = row.closed_at || row.verified_at || row.work_end_at
    if (!pmDayInRange(doneAt, filters.dateFrom, filters.dateTo)) return false
    if (scopedPlanIds.size && row.pm_plan_id && !scopedPlanIds.has(row.pm_plan_id)) return false
    if (scopedPlanIds.size && !row.pm_plan_id) return false
    return true
  }).length

  return {
    rows: rows.map((row) => stripPrivateReportKeys(row, [
      '_location_id',
      '_department_id',
      '_equipment_id',
      '_area_id',
      '_activity_type_id',
      '_assignee_ids',
      '_plan_id',
      '_due_in_period',
      'schedule_bucket',
      'schedule_type_key',
      'next_due_at_raw',
      'grace_days',
    ])),
    kpis: buildPmScheduleKpis(rows, completedWoCount),
    charts: {
      by_status: pmChartCountsByKey(rows, (row) => row.status || '—'),
      due_buckets: pmChartCountsByKey(
        rows.filter((row) => ['upcoming', 'due', 'overdue'].includes(row.schedule_bucket)),
        (row) => (row.schedule_bucket === 'due' ? 'Due' : row.schedule_bucket === 'overdue' ? 'Overdue' : 'Upcoming'),
      ),
      by_department: pmChartCountsByKey(rows, (row) => row.department || '—'),
    },
    notes: [
      'Completed PM Work Orders counts preventive work orders completed in the period for the filtered PM plans.',
    ],
  }
}

async function buildPmComplianceReport(orgId, filters, now) {
  const [workOrders, plans] = await Promise.all([
    loadPmWorkOrdersForPrebuilt(orgId, { locationId: filters.locationId }),
    loadPmPlansForPrebuilt(orgId, { locationId: filters.locationId }),
  ])
  const planMap = new Map(plans.map((row) => [row.id, row]))
  const planIds = [...new Set(workOrders.map((row) => row.pm_plan_id).filter(Boolean))]
  const eqIds = [
    ...workOrders.map((row) => row.equipment_id),
    ...plans.map((row) => row.equipment_id),
  ]
  const locIds = [
    ...workOrders.map((row) => row.assigned_location_id),
    ...plans.map((row) => row.location_id),
  ]
  const deptIds = [
    ...workOrders.map((row) => row.assigned_department_id),
    ...plans.map((row) => row.department_id),
  ]
  const activityIds = plans.map((row) => row.activity_type_id)
  const woIds = workOrders.map((row) => row.id)

  const [eqMap, locMap, deptMap, activityMap, assigneeMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('pm_activity_types', 'id, name', activityIds),
    loadAssigneesByWorkOrder(orgId, woIds),
  ])

  const occurrenceRows = []

  for (const row of workOrders) {
    const plan = row.pm_plan_id ? planMap.get(row.pm_plan_id) : null
    if (plan && String(plan.status || '') === 'inactive') continue
    if (String(row.status || '') === 'cancelled') continue
    const scheduledDue = row.scheduled_at || row.planned_end_at || row.planned_start_at || null
    if (!pmDayInRange(scheduledDue, filters.dateFrom, filters.dateTo)) continue
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const plant = row.assigned_location_id ? locMap.get(row.assigned_location_id) : null
    const department = row.assigned_department_id ? deptMap.get(row.assigned_department_id) : null
    const activity = plan?.activity_type_id ? activityMap.get(plan.activity_type_id) : null
    const assignees = assigneeMap.get(row.id) || []
    const completedAt = pmCompletionTimestamp(row)
    const complianceKey = classifyPmCompliance({
      scheduled_due: scheduledDue,
      closed_at: row.closed_at,
      verified_at: row.verified_at,
      work_end_at: row.work_end_at,
      grace_days: plan?.grace_days,
    }, now)

    occurrenceRows.push({
      id: row.id,
      plan_number: plan?.plan_number || '',
      name: plan?.name || '',
      activity_type: activity?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      department: department?.name || '',
      plant: plant?.name || '',
      scheduled_due: scheduledDue ? formatCalendarDate(String(scheduledDue).slice(0, 10)) : '',
      scheduled_due_raw: scheduledDue,
      wo_number: displayWorkOrderNumber(row),
      wo_status: row.status || '',
      completion_date: completedAt ? formatDisplayDateTime(completedAt) : '',
      compliance_status: complianceLabel(complianceKey),
      compliance_key: complianceKey,
      assignees: assignees.map((item) => item.name).filter(Boolean).join(', '),
      schedule_type: scheduleTypeLabel(plan?.schedule_type),
      schedule_type_key: plan?.schedule_type || '',
      priority: row.priority || plan?.priority || '',
      status: row.status || '',
      _location_id: row.assigned_location_id || null,
      _department_id: row.assigned_department_id || null,
      _equipment_id: row.equipment_id || null,
      _area_id: equipment?.area_id || null,
      _activity_type_id: plan?.activity_type_id || null,
      _assignee_ids: assignees.map((item) => item.id).filter(Boolean),
      _plan_id: row.pm_plan_id || null,
    })
  }

  // Open plan dues in period without a generated WO for that due (verifiable current occurrence only).
  const generatedDueKeys = new Set(
    occurrenceRows
      .filter((row) => row._plan_id && row.scheduled_due_raw)
      .map((row) => `${row._plan_id}:${String(row.scheduled_due_raw).slice(0, 10)}`),
  )
  for (const plan of plans) {
    if (String(plan.status || '') === 'inactive') continue
    if (!pmDayInRange(plan.next_due_at, filters.dateFrom, filters.dateTo)) continue
    const dueKey = `${plan.id}:${String(plan.next_due_at).slice(0, 10)}`
    if (generatedDueKeys.has(dueKey)) continue
    if (plan.last_generated_due_at && String(plan.last_generated_due_at).slice(0, 10) === String(plan.next_due_at).slice(0, 10)) {
      continue
    }
    const equipment = plan.equipment_id ? eqMap.get(plan.equipment_id) : null
    const plant = plan.location_id ? locMap.get(plan.location_id) : null
    const department = plan.department_id ? deptMap.get(plan.department_id) : null
    const activity = plan.activity_type_id ? activityMap.get(plan.activity_type_id) : null
    const complianceKey = classifyPmCompliance({
      scheduled_due: plan.next_due_at,
      grace_days: plan.grace_days,
    }, now)
    occurrenceRows.push({
      id: `plan-due:${plan.id}:${String(plan.next_due_at).slice(0, 10)}`,
      plan_number: plan.plan_number || '',
      name: plan.name || '',
      activity_type: activity?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      department: department?.name || '',
      plant: plant?.name || '',
      scheduled_due: formatCalendarDate(String(plan.next_due_at).slice(0, 10)),
      scheduled_due_raw: plan.next_due_at,
      wo_number: '',
      wo_status: '',
      completion_date: '',
      compliance_status: complianceLabel(complianceKey),
      compliance_key: complianceKey,
      assignees: '',
      schedule_type: scheduleTypeLabel(plan.schedule_type),
      schedule_type_key: plan.schedule_type || '',
      priority: plan.priority || '',
      status: resolveLivePlanStatus(plan, now),
      _location_id: plan.location_id || null,
      _department_id: plan.department_id || null,
      _equipment_id: plan.equipment_id || null,
      _area_id: plan.area_id || equipment?.area_id || null,
      _activity_type_id: plan.activity_type_id || null,
      _assignee_ids: [],
      _plan_id: plan.id,
    })
  }

  const rows = filterPmPrebuiltRows(occurrenceRows, filters)
  return {
    rows: rows.map((row) => stripPrivateReportKeys(row, [
      '_location_id',
      '_department_id',
      '_equipment_id',
      '_area_id',
      '_activity_type_id',
      '_assignee_ids',
      '_plan_id',
      'compliance_key',
      'schedule_type_key',
      'scheduled_due_raw',
      'priority',
      'status',
      'schedule_type',
    ])),
    kpis: buildPmComplianceKpis(rows),
    charts: {
      compliance_distribution: pmChartCountsByKey(rows, (row) => row.compliance_status || '—'),
      compliance_trend: trendByMonth(rows, (row) => row.scheduled_due_raw).map((point) => ({
        label: point.label,
        count: point.count,
      })),
      by_department: departmentComplianceRates(rows),
    },
    notes: [
      'Compliance uses generated SCWO scheduled due dates. Historical occurrences without a generated work order are not reconstructed from next_due history.',
    ],
  }
}

async function buildPmVsBreakdownReport(orgId, filters, now) {
  const workOrders = await loadPmAndBreakdownWorkOrders(orgId, { locationId: filters.locationId })
  const planIds = workOrders.map((row) => row.pm_plan_id)
  const eqIds = workOrders.map((row) => row.equipment_id)
  const locIds = workOrders.map((row) => row.assigned_location_id)
  const deptIds = workOrders.map((row) => row.assigned_department_id)
  const woIds = workOrders.map((row) => row.id)

  const [planMap, eqMap, locMap, deptMap, assigneeMap] = await Promise.all([
    fetchByIds('pm_plans', 'id, plan_number, name, activity_type_id', planIds),
    fetchByIds('equipment', 'id, name, code, location_id, area_id', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    loadAssigneesByWorkOrder(orgId, woIds),
  ])
  const activityIds = [...planMap.values()].map((row) => row.activity_type_id)
  const activityMap = await fetchByIds('pm_activity_types', 'id, name', activityIds)

  const mapped = workOrders.map((row) => {
    const isPm = row.source_type === 'preventive_maintenance' || Boolean(row.pm_plan_id)
    const isBreakdown = Boolean(row.is_breakdown)
    // Population for this report: PM SCWO and/or explicit breakdowns only.
    if (!isPm && !isBreakdown) return null
    const plan = row.pm_plan_id ? planMap.get(row.pm_plan_id) : null
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    const plant = row.assigned_location_id ? locMap.get(row.assigned_location_id) : null
    const department = row.assigned_department_id ? deptMap.get(row.assigned_department_id) : null
    const activity = plan?.activity_type_id ? activityMap.get(plan.activity_type_id) : null
    const completedAt = pmCompletionTimestamp(row)
    const hours = row.breakdown_duration_hours != null && row.breakdown_duration_hours !== ''
      ? row.breakdown_duration_hours
      : null

    return {
      id: row.id,
      wo_number: displayWorkOrderNumber(row),
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      created_at_raw: row.created_at || '',
      source: SOURCE_LABELS[row.source_type] || row.source_type || '',
      source_type: row.source_type || '',
      plan_number: plan?.plan_number || '',
      activity_type: activity?.name || '',
      equipment: equipment
        ? (equipment.code ? `${equipment.code} — ${equipment.name}` : equipment.name)
        : '',
      department: department?.name || '',
      plant: plant?.name || '',
      priority: row.priority || '',
      status: row.status || '',
      is_breakdown: isBreakdown ? 'Yes' : 'No',
      breakdown_hours: hours == null ? '—' : hours,
      breakdown_hours_raw: hours,
      completion_date: completedAt ? formatDisplayDateTime(completedAt) : '',
      is_pm: isPm,
      is_breakdown_flag: isBreakdown,
      _location_id: row.assigned_location_id || null,
      _department_id: row.assigned_department_id || null,
      _equipment_id: row.equipment_id || null,
      _area_id: equipment?.area_id || null,
      _activity_type_id: plan?.activity_type_id || null,
      _assignee_ids: (assigneeMap.get(row.id) || []).map((item) => item.id).filter(Boolean),
      _plan_id: row.pm_plan_id || null,
    }
  }).filter(Boolean)

  const dated = mapped.filter((row) => pmDayInRange(row.created_at_raw, filters.dateFrom, filters.dateTo))
  const rows = filterPmPrebuiltRows(dated, filters).filter((row) => {
    // Keep only PM and/or breakdown rows in the percentage population.
    return row.is_pm || row.is_breakdown_flag
  })

  const kpiRows = rows.map((row) => ({
    is_pm: row.is_pm,
    is_breakdown: row.is_breakdown_flag,
    breakdown_hours: row.breakdown_hours_raw,
    department: row.department,
  }))

  return {
    rows: rows.map((row) => stripPrivateReportKeys(row, [
      '_location_id',
      '_department_id',
      '_equipment_id',
      '_area_id',
      '_activity_type_id',
      '_assignee_ids',
      '_plan_id',
      'created_at_raw',
      'source_type',
      'is_pm',
      'is_breakdown_flag',
      'breakdown_hours_raw',
    ])),
    kpis: buildPmVsBreakdownKpis(kpiRows).map((kpi) => (
      kpi.key === 'downtime_hours'
        ? { ...kpi, value: kpi.display == null || kpi.display === '—' ? '—' : kpi.value }
        : kpi
    )),
    charts: {
      distribution: [
        { label: 'PM', count: kpiRows.filter((row) => row.is_pm).length },
        { label: 'Breakdown', count: kpiRows.filter((row) => row.is_breakdown).length },
      ],
      monthly_trend: (() => {
        const months = new Map()
        for (const row of rows) {
          const month = String(row.created_at_raw || '').slice(0, 7)
          if (!/^\d{4}-\d{2}$/.test(month)) continue
          if (!months.has(month)) months.set(month, { label: month, pm: 0, breakdown: 0 })
          const bucket = months.get(month)
          if (row.is_pm) bucket.pm += 1
          if (row.is_breakdown_flag) bucket.breakdown += 1
        }
        return [...months.values()]
          .sort((a, b) => a.label.localeCompare(b.label))
          .flatMap((row) => [
            { label: `${row.label} PM`, count: row.pm },
            { label: `${row.label} BD`, count: row.breakdown },
          ])
      })(),
      breakdown_by_department: pmChartCountsByKey(
        rows.filter((row) => row.is_breakdown_flag),
        (row) => row.department || '—',
      ),
      downtime_by_department: (() => {
        const map = new Map()
        for (const row of kpiRows) {
          if (!row.is_breakdown || row.breakdown_hours == null) continue
          const dept = row.department || '—'
          map.set(dept, (map.get(dept) || 0) + Number(row.breakdown_hours))
        }
        return [...map.entries()]
          .map(([label, count]) => ({ label, count: Math.round(count * 10) / 10 }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 12)
      })(),
    },
  }
}

async function buildWoBreakdownReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const workOrders = await loadWorkOrdersForPrebuilt(orgId, { locationId: filters.locationId })
  const mapped = await mapPrebuiltWorkOrderRows(orgId, workOrders, phaseMap, now)
  const byId = new Map(workOrders.map((row) => [row.id, row]))
  const datedFixed = mapped.filter((row) => {
    if (!row._is_breakdown) return false
    const raw = byId.get(row.id)
    const basisIso = raw?.breakdown_start_at || raw?.created_at
    return dayInRange(basisIso, filters.dateFrom, filters.dateTo)
  })
  const rows = filterPrebuiltWorkOrderRows(datedFixed, filters, { requireBreakdown: true })
  const kpiRows = rows.map((row) => {
    const raw = byId.get(row.id)
    return {
      equipment_id: row.equipment_id,
      equipment: row.equipment,
      asset_code: row.asset_code,
      department: row.department,
      breakdown_hours: row.breakdown_hours_raw,
      breakdown_start_at: raw?.breakdown_start_at || null,
      breakdown_end_at: raw?.breakdown_end_at || null,
      status: row.status,
      _ongoing: row._ongoing,
      _phase_map: phaseMap,
    }
  })
  return {
    rows: publicWoPrebuiltRows(rows),
    kpis: buildWoBreakdownKpis(kpiRows).map((kpi) => (
      kpi.key === 'downtime_hours'
        ? { ...kpi, value: kpi.display == null || kpi.display === '—' ? '—' : kpi.value }
        : kpi
    )),
    charts: {
      by_month: trendByDay(rows.map((row) => {
        const raw = byId.get(row.id)
        return { ...row, _month: String(raw?.breakdown_start_at || raw?.created_at || '').slice(0, 7) }
      }), (row) => (row._month ? `${row._month}-01` : null)).map((point) => ({
        label: point.label.slice(0, 7),
        count: point.count,
      })),
      downtime_by_department: (() => {
        const map = new Map()
        for (const row of kpiRows) {
          if (row.breakdown_hours == null) continue
          const dept = row.department || '—'
          map.set(dept, (map.get(dept) || 0) + Number(row.breakdown_hours))
        }
        return [...map.entries()]
          .map(([label, count]) => ({ label, count: round1(count) }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 12)
      })(),
      top_assets: (() => {
        const map = new Map()
        for (const row of kpiRows) {
          if (row.breakdown_hours == null) continue
          const label = row.equipment || row.asset_code || '—'
          map.set(label, (map.get(label) || 0) + Number(row.breakdown_hours))
        }
        return [...map.entries()]
          .map(([label, count]) => ({ label, count: round1(count) }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 10)
      })(),
      by_priority: woChartCountsByKey(rows, (row) => row.priority || '—'),
    },
  }
}

async function loadOrgCurrency(orgId) {
  const { data, error } = await supabaseAdmin
    .from('organizations')
    .select('currency')
    .eq('id', orgId)
    .maybeSingle()
  if (error) throw error
  return data?.currency || 'INR'
}

async function buildAssetRegisterReport(orgId, filters) {
  const assets = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('equipment')
      .select('id, name, code, qr_code, location_id, area_id, department_id, reading_required, last_meter_reading, last_meter_reading_at, is_active, created_at')
      .eq('org_id', orgId)
    if (filters.locationId) query = query.eq('location_id', filters.locationId)
    if (filters.equipmentId) query = query.eq('id', filters.equipmentId)
    return query.order('name', { ascending: true })
  })

  const locIds = assets.map((row) => row.location_id)
  const deptIds = assets.map((row) => row.department_id)
  const areaIds = assets.map((row) => row.area_id)
  const [locMap, deptMap, areaMap, valuesByEquipment] = await Promise.all([
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('areas', 'id, name, location_id', areaIds),
    loadEquipmentValuesByIds(orgId, assets.map((row) => row.id)),
  ])

  const mapped = assets.map((row) => {
    const area = row.area_id ? areaMap.get(row.area_id) : null
    return {
      id: row.id,
      name: row.name || '',
      code: row.code || '',
      qr_code: row.qr_code || '',
      plant: row.location_id ? (locMap.get(row.location_id)?.name || '') : '',
      department: row.department_id ? (deptMap.get(row.department_id)?.name || '') : '',
      area: area?.name || '',
      is_active: row.is_active === false ? 'No' : 'Yes',
      reading_required: row.reading_required ? 'Yes' : 'No',
      last_meter_reading: row.last_meter_reading ?? '',
      last_meter_reading_at: row.last_meter_reading_at
        ? formatDisplayDateTime(row.last_meter_reading_at)
        : '',
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      _location_id: row.location_id || null,
      _department_id: row.department_id || null,
      _area_id: row.area_id || null,
      _equipment_id: row.id,
      _is_active: row.is_active !== false,
      _reading_required: Boolean(row.reading_required),
    }
  }).filter((row) => {
    if (filters.orderFromId && row._department_id !== filters.orderFromId) return false
    if (filters.locationId && row._location_id !== filters.locationId) return false
    if (filters.areaId && row._area_id !== filters.areaId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.assetActive === 'active' && !row._is_active) return false
    if (filters.assetActive === 'inactive' && row._is_active) return false
    if (filters.meterRequired === 'yes' && !row._reading_required) return false
    if (filters.meterRequired === 'no' && row._reading_required) return false
    if (!matchesCatalogFilters(row._equipment_id, valuesByEquipment, filters.catalogFilters)) return false
    if (!filters.search) return true
    return [row.name, row.code, row.qr_code, row.plant, row.department, row.area]
      .some((value) => matchesSearch(value, filters.search))
  })

  const enriched = await enrichRowsWithCatalogParents(orgId, mapped, {
    valuesByEquipment,
    loadEquipmentValuesByIds,
  })

  return {
    rows: enriched.map((row) => stripPrivateReportKeys(row, [
      '_location_id',
      '_department_id',
      '_area_id',
      '_equipment_id',
      '_is_active',
      '_reading_required',
    ])),
    kpis: buildAssetRegisterKpis(mapped),
    charts: {
      by_department: assetChartCountsByKey(mapped, (row) => row.department || '—'),
      active_vs_inactive: assetChartCountsByKey(mapped, (row) => (row._is_active ? 'Active' : 'Inactive')),
    },
    dynamic_columns: (await catalogColumnDefsForOrg(orgId)).slice(0, 20),
  }
}

async function buildAssetMaintenanceHistoryReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const workOrders = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(WO_PREBUILT_SELECT)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      .not('equipment_id', 'is', null)
    if (filters.locationId) query = query.eq('assigned_location_id', filters.locationId)
    if (filters.equipmentId) query = query.eq('equipment_id', filters.equipmentId)
    return query.order('created_at', { ascending: false })
  })

  const eqIds = workOrders.map((row) => row.equipment_id)
  const locIds = workOrders.map((row) => row.assigned_location_id)
  const deptIds = workOrders.map((row) => row.assigned_department_id)
  const planIds = workOrders.map((row) => row.pm_plan_id)
  const woIds = workOrders.map((row) => row.id)

  const [eqMap, locMap, deptMap, planMap, assigneeMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, area_id, department_id', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('pm_plans', 'id, plan_number, name', planIds),
    loadAssigneesByWorkOrder(orgId, woIds),
  ])

  const mapped = workOrders.map((row) => {
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    if (!equipment) return null
    const plant = row.assigned_location_id ? locMap.get(row.assigned_location_id) : null
    const department = row.assigned_department_id ? deptMap.get(row.assigned_department_id) : null
    const plan = row.pm_plan_id ? planMap.get(row.pm_plan_id) : null
    const assignees = assigneeMap.get(row.id) || []
    const completedAt = completionTimestamp(row)
    const hours = row.breakdown_duration_hours != null && row.breakdown_duration_hours !== ''
      ? row.breakdown_duration_hours
      : null
    const isPm = row.source_type === 'preventive_maintenance' || Boolean(row.pm_plan_id)

    return {
      id: row.id,
      wo_number: displayWorkOrderNumber(row),
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      created_at_raw: row.created_at || '',
      asset_name: equipment.name || '',
      asset_code: equipment.code || '',
      source: SOURCE_LABELS[row.source_type] || row.source_type || '',
      source_type: row.source_type || '',
      plan_number: plan?.plan_number || '',
      short_description: plainTextFromRich(row.short_description || row.problem_description),
      department: department?.name || '',
      priority: row.priority || '',
      status: row.status || '',
      assignees: assignees.map((item) => item.name).filter(Boolean).join(', '),
      work_start_at: row.work_start_at ? formatDisplayDateTime(row.work_start_at) : '',
      work_end_at: row.work_end_at ? formatDisplayDateTime(row.work_end_at) : '',
      completion_date: completedAt ? formatDisplayDateTime(completedAt) : '',
      is_breakdown: row.is_breakdown ? 'Yes' : 'No',
      breakdown_hours: hours == null ? '—' : hours,
      breakdown_hours_raw: hours,
      root_cause: plainTextFromRich(row.root_cause),
      action_taken: plainTextFromRich(row.action_taken),
      equipment_id: row.equipment_id,
      _is_pm: isPm,
      _is_breakdown: Boolean(row.is_breakdown),
      _location_id: row.assigned_location_id || null,
      _department_id: row.assigned_department_id || null,
      _equipment_id: row.equipment_id,
      _assignee_ids: assignees.map((item) => item.id).filter(Boolean),
    }
  }).filter(Boolean)

  const dated = mapped.filter((row) => dayInRange(row.created_at_raw, filters.dateFrom, filters.dateTo))
  const rows = dated.filter((row) => {
    if (filters.orderFromId && row._department_id !== filters.orderFromId) return false
    if (filters.locationId && row._location_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.priority && !sameText(row.priority, filters.priority)) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.sourceType) {
      const allowed = SOURCE_TYPE_FILTER_MAP[filters.sourceType] || [filters.sourceType]
      if (!allowed.includes(row.source_type)) return false
    }
    if (!matchesBreakdownFilter(row._is_breakdown, filters.isBreakdown)) return false
    if (filters.assignedTo && !(row._assignee_ids || []).includes(filters.assignedTo)) return false
    if (!filters.search) return true
    return [
      row.wo_number,
      row.asset_name,
      row.asset_code,
      row.short_description,
      row.department,
      row.assignees,
      row.status,
    ].some((value) => matchesSearch(value, filters.search))
  })

  return {
    rows: rows.map((row) => stripPrivateReportKeys(row, [
      '_is_pm',
      '_is_breakdown',
      '_location_id',
      '_department_id',
      '_equipment_id',
      '_assignee_ids',
      'created_at_raw',
      'source_type',
      'breakdown_hours_raw',
    ])),
    kpis: buildAssetHistoryKpis(rows, phaseMap).map((kpi) => (
      kpi.key === 'downtime_hours'
        ? { ...kpi, value: kpi.display == null || kpi.display === '—' ? '—' : kpi.value }
        : kpi
    )),
    charts: {
      by_month: assetTrendByMonth(rows, (row) => row.created_at_raw),
      pm_vs_breakdown: [
        { label: 'PM', count: rows.filter((row) => row._is_pm).length },
        { label: 'Breakdown', count: rows.filter((row) => row._is_breakdown).length },
      ],
      by_priority: assetChartCountsByKey(rows, (row) => row.priority || '—'),
    },
  }
}

async function loadAssignmentsForWorkload(orgId, { employeeId } = {}) {
  return fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_order_assignees')
      .select('id, work_order_id, employee_id, created_at')
      .eq('org_id', orgId)
    if (employeeId) query = query.eq('employee_id', employeeId)
    return query.order('created_at', { ascending: false })
  })
}

async function buildTechnicianWorkloadReport(orgId, filters, now) {
  const phaseMap = await loadWoPhaseMap(orgId)
  const assignments = await loadAssignmentsForWorkload(orgId, {
    employeeId: filters.assignedTo || null,
  })

  const datedAssignments = assignments.filter((row) => (
    dayInRange(row.created_at, filters.dateFrom, filters.dateTo)
  ))

  const woIds = [...new Set(datedAssignments.map((row) => row.work_order_id).filter(Boolean))]
  if (!woIds.length) {
    return {
      rows: [],
      kpis: buildTechnicianWorkloadKpis([], 0, phaseMap, now),
      charts: {
        by_technician: [],
        active_by_technician: [],
        by_status: [],
      },
      notes: [
        'Date basis: Work Order Assignment Date (manual_work_order_assignees.created_at).',
        'Counts reflect assignment volume, not labor hours or productivity.',
      ],
    }
  }

  const workOrders = []
  for (let i = 0; i < woIds.length; i += 200) {
    const chunk = woIds.slice(i, i + 200)
    const { data, error } = await supabaseAdmin
      .from('manual_work_orders')
      .select(WO_PREBUILT_SELECT)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      .in('id', chunk)
    if (error) throw error
    workOrders.push(...(data || []))
  }

  const woMap = new Map(workOrders.map((row) => [row.id, row]))
  const employeeIds = [...new Set(datedAssignments.map((row) => row.employee_id).filter(Boolean))]
  const empMap = await fetchByIds(
    'org_employees',
    'id, emp_id, name, department_id, location_id, is_active',
    employeeIds,
  )
  const deptIds = [...empMap.values()].map((row) => row.department_id)
  const locIds = [
    ...[...empMap.values()].map((row) => row.location_id),
    ...workOrders.map((row) => row.assigned_location_id),
  ]
  const woDeptIds = workOrders.map((row) => row.assigned_department_id)
  const [deptMap, locMap] = await Promise.all([
    fetchByIds('departments', 'id, name', [...deptIds, ...woDeptIds]),
    fetchByIds('org_locations', 'id, name', locIds),
  ])

  // assignment key: employee + work order (dedupe if any duplicate rows)
  const byEmployee = new Map()

  for (const assignment of datedAssignments) {
    const wo = woMap.get(assignment.work_order_id)
    if (!wo) continue

    if (filters.locationId && wo.assigned_location_id !== filters.locationId) continue
    if (filters.orderFromId && wo.assigned_department_id !== filters.orderFromId) continue
    if (filters.equipmentId && wo.equipment_id !== filters.equipmentId) continue
    if (filters.status && wo.status !== filters.status) continue
    if (filters.priority && !sameText(wo.priority, filters.priority)) continue
    if (filters.sourceType) {
      const allowed = SOURCE_TYPE_FILTER_MAP[filters.sourceType] || [filters.sourceType]
      if (!allowed.includes(wo.source_type)) continue
    }

    const employeeId = assignment.employee_id
    if (!employeeId) continue
    if (!byEmployee.has(employeeId)) byEmployee.set(employeeId, new Map())
    const woBucket = byEmployee.get(employeeId)
    const existing = woBucket.get(wo.id)
    const assignedAt = assignment.created_at || null
    if (!existing || (assignedAt && String(assignedAt) > String(existing.assigned_at || ''))) {
      woBucket.set(wo.id, {
        ...wo,
        assigned_at: assignedAt,
        assignment_created_at: assignedAt,
      })
    }
  }

  const techRows = []
  for (const [employeeId, woBucket] of byEmployee.entries()) {
    const employee = empMap.get(employeeId)
    const woRows = [...woBucket.values()]
    const tallies = tallyTechnicianWorkload(woRows, phaseMap, now)
    const department = employee?.department_id ? deptMap.get(employee.department_id) : null
    const location = employee?.location_id ? locMap.get(employee.location_id) : null
    techRows.push({
      id: employeeId,
      emp_id: employee?.emp_id || '',
      technician_name: employee?.name || 'Unknown technician',
      department: department?.name || '',
      location: location?.name || '',
      total_assigned: tallies.total,
      open_assignments: tallies.open,
      in_progress_assignments: tallies.in_progress,
      completed_assignments: tallies.completed,
      overdue_assignments: tallies.overdue,
      latest_assignment_at: tallies.latest_assignment_at
        ? formatDisplayDateTime(tallies.latest_assignment_at)
        : '',
      _employee_id: employeeId,
      _is_active: employee?.is_active !== false,
    })
  }

  techRows.sort((a, b) => (
    b.total_assigned - a.total_assigned
    || String(a.technician_name).localeCompare(String(b.technician_name))
  ))

  const filtered = techRows.filter((row) => {
    if (!filters.search) return true
    return [
      row.emp_id,
      row.technician_name,
      row.department,
      row.location,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const remainingEmpIds = new Set(filtered.map((row) => row.id))
  const uniqueWoRows = []
  const uniqueSeen = new Set()
  for (const [employeeId, woBucket] of byEmployee.entries()) {
    if (!remainingEmpIds.has(employeeId)) continue
    for (const wo of woBucket.values()) {
      if (uniqueSeen.has(wo.id)) continue
      uniqueSeen.add(wo.id)
      uniqueWoRows.push(wo)
    }
  }

  return {
    rows: filtered.map((row) => stripPrivateReportKeys(row, ['_employee_id', '_is_active'])),
    kpis: buildTechnicianWorkloadKpis(uniqueWoRows, filtered.length, phaseMap, now),
    charts: {
      by_technician: workloadBars(filtered, { valueKey: 'total_assigned' }),
      active_by_technician: workloadBars(
        filtered.map((row) => ({
          ...row,
          // Active = open + in progress only (overdue overlaps those buckets).
          active_assignments:
            (Number(row.open_assignments) || 0)
            + (Number(row.in_progress_assignments) || 0),
        })),
        { valueKey: 'active_assignments' },
      ),
      by_status: statusDistributionFromUniqueWos(uniqueWoRows, phaseMap, now),
    },
    notes: [
      'Date basis: Work Order Assignment Date (when the technician was assigned).',
      'Overall KPIs count unique work orders; the detailed table counts one assignment per technician per work order.',
      'Overdue is counted separately in KPIs and as a mutually exclusive status segment in the chart.',
      'Assignment counts do not represent labor hours, attendance, overtime, or productivity.',
    ],
  }
}

async function buildAssetMaintenanceCostReport(orgId, filters) {
  const companyCurrency = await loadOrgCurrency(orgId)
  const workOrders = await fetchAllPages(() => {
    let query = supabaseAdmin
      .from('manual_work_orders')
      .select(`${WO_PREBUILT_SELECT}, vendor_id, vendor_currency`)
      .eq('org_id', orgId)
      .neq('status', 'draft')
      .not('equipment_id', 'is', null)
      .not('vendor_expense', 'is', null)
    if (filters.locationId) query = query.eq('assigned_location_id', filters.locationId)
    if (filters.equipmentId) query = query.eq('equipment_id', filters.equipmentId)
    if (filters.vendorId) query = query.eq('vendor_id', filters.vendorId)
    return query.order('created_at', { ascending: false })
  })

  const eqIds = workOrders.map((row) => row.equipment_id)
  const locIds = workOrders.map((row) => row.assigned_location_id)
  const deptIds = workOrders.map((row) => row.assigned_department_id)
  const vendorIds = workOrders.map((row) => row.vendor_id)

  const [eqMap, locMap, deptMap, vendorMap] = await Promise.all([
    fetchByIds('equipment', 'id, name, code, location_id, department_id', eqIds),
    fetchByIds('org_locations', 'id, name', locIds),
    fetchByIds('departments', 'id, name', deptIds),
    fetchByIds('vendors', 'id, name', vendorIds),
  ])

  const mapped = workOrders.map((row) => {
    const expense = row.vendor_expense
    if (expense == null || expense === '' || Number.isNaN(Number(expense))) return null
    const equipment = row.equipment_id ? eqMap.get(row.equipment_id) : null
    if (!equipment) return null
    const plant = row.assigned_location_id ? locMap.get(row.assigned_location_id) : null
    const department = row.assigned_department_id ? deptMap.get(row.assigned_department_id) : null
    const vendor = row.vendor_id ? vendorMap.get(row.vendor_id) : null
    const currency = resolveVendorCurrency(row.vendor_currency, companyCurrency)

    return {
      id: row.id,
      asset_name: equipment.name || '',
      asset_code: equipment.code || '',
      department: department?.name || '',
      plant: plant?.name || '',
      wo_number: displayWorkOrderNumber(row),
      created_at: row.created_at ? formatDisplayDateTime(row.created_at) : '',
      created_at_raw: row.created_at || '',
      source: SOURCE_LABELS[row.source_type] || row.source_type || '',
      source_type: row.source_type || '',
      vendor_name: vendor?.name || '',
      recorded_expense: Number(expense),
      expense_raw: Number(expense),
      currency,
      status: row.status || '',
      equipment_id: row.equipment_id,
      _location_id: row.assigned_location_id || null,
      _department_id: row.assigned_department_id || null,
      _equipment_id: row.equipment_id,
      _vendor_id: row.vendor_id || null,
    }
  }).filter(Boolean)

  const dated = mapped.filter((row) => dayInRange(row.created_at_raw, filters.dateFrom, filters.dateTo))
  const rows = dated.filter((row) => {
    if (filters.orderFromId && row._department_id !== filters.orderFromId) return false
    if (filters.locationId && row._location_id !== filters.locationId) return false
    if (filters.equipmentId && row._equipment_id !== filters.equipmentId) return false
    if (filters.vendorId && row._vendor_id !== filters.vendorId) return false
    if (filters.status && row.status !== filters.status) return false
    if (filters.sourceType) {
      const allowed = SOURCE_TYPE_FILTER_MAP[filters.sourceType] || [filters.sourceType]
      if (!allowed.includes(row.source_type)) return false
    }
    if (!filters.search) return true
    return [
      row.asset_name,
      row.asset_code,
      row.wo_number,
      row.vendor_name,
      row.department,
      row.plant,
    ].some((value) => matchesSearch(value, filters.search))
  })

  const { kpis, by_currency: byCurrency } = buildAssetCostKpis(rows)
  const singleCurrency = byCurrency.length <= 1

  return {
    rows: rows.map((row) => stripPrivateReportKeys(row, [
      '_location_id',
      '_department_id',
      '_equipment_id',
      '_vendor_id',
      'created_at_raw',
      'source_type',
      'expense_raw',
    ])),
    kpis,
    charts: {
      by_asset: expenseByAsset(rows),
      by_department: expenseByDepartment(rows),
      // Monthly expense trend only when a single currency is present (no FX summing).
      by_month: singleCurrency
        ? assetSumByMonth(rows, (row) => row.created_at_raw, (row) => row.expense_raw)
        : [],
    },
    notes: [
      'Shows recorded vendor expense on work orders only. Labor, materials and lifecycle cost are not included.',
      byCurrency.length > 1
        ? `Expenses span ${byCurrency.map((row) => row.currency).join(', ')} — totals are not converted across currencies.`
        : null,
      !singleCurrency
        ? 'Monthly expense trend is hidden when multiple currencies are present.'
        : null,
    ].filter(Boolean),
  }
}

export async function getReportData(orgId, session, reportKey, query = {}, now = new Date()) {
  const catalog = getReportCatalog(reportKey)
  if (!catalog) throw httpError('Unknown report', 404)

  const forExport = Boolean(query.for_export)
  const maxRows = forExport
    ? Math.min(Math.max(Number(query.max_rows) || REPORT_EXPORT_MAX_ROWS, 1), REPORT_EXPORT_MAX_ROWS)
    : Math.min(Math.max(Number(query.max_rows) || REPORT_UI_MAX_ROWS, 1), REPORT_UI_MAX_ROWS)

  return reportFetchContext.run({ maxRows }, async () => {
    const filters = resolveFilters(session, query)
    const orgName = await loadOrgName(orgId)
    const locations = await loadLocations(orgId, resolveReportLocationFilter(session, null))

    let payload
    if (catalog.kind === 'plant') {
      payload = await buildPlantReport(orgId, filters, now)
    } else if (catalog.kind === 'overdue') {
      payload = await buildOverdueReport(orgId, filters, now)
    } else if (catalog.kind === 'unified') {
      payload = await buildUnifiedReport(orgId, filters, now)
    } else if (catalog.kind === 'scheduled') {
      payload = await buildUnifiedReport(orgId, { ...filters, orderType: 'scheduled' }, now)
    } else if (catalog.kind === 'work_request') {
      payload = await buildWorkRequestReport(orgId, filters)
    } else if (catalog.kind === 'wr_summary') {
      payload = await buildWrSummaryReport(orgId, filters)
    } else if (catalog.kind === 'wr_approval') {
      payload = await buildWrApprovalConversionReport(orgId, filters)
    } else if (catalog.kind === 'wo_summary') {
      payload = await buildWoSummaryReport(orgId, filters, now)
    } else if (catalog.kind === 'wo_backlog') {
      payload = await buildWoBacklogAgingReport(orgId, filters, now)
    } else if (catalog.kind === 'wo_completion') {
      payload = await buildWoCompletionReport(orgId, filters, now)
    } else if (catalog.kind === 'wo_breakdown') {
      payload = await buildWoBreakdownReport(orgId, filters, now)
    } else if (catalog.kind === 'pm_schedule') {
      payload = await buildPmScheduleDueReport(orgId, filters, now)
    } else if (catalog.kind === 'pm_compliance') {
      payload = await buildPmComplianceReport(orgId, filters, now)
    } else if (catalog.kind === 'pm_vs_breakdown') {
      payload = await buildPmVsBreakdownReport(orgId, filters, now)
    } else if (catalog.kind === 'asset_register') {
      payload = await buildAssetRegisterReport(orgId, filters)
    } else if (catalog.kind === 'asset_history') {
      payload = await buildAssetMaintenanceHistoryReport(orgId, filters, now)
    } else if (catalog.kind === 'asset_cost') {
      payload = await buildAssetMaintenanceCostReport(orgId, filters)
    } else if (catalog.kind === 'technician_workload') {
      payload = await buildTechnicianWorkloadReport(orgId, filters, now)
    } else if (catalog.kind === 'task_summary') {
      payload = await buildTaskSummaryReport(orgId, filters, now)
    } else if (catalog.kind === 'warranty_expiry') {
      payload = await buildWarrantyExpiryReport(orgId, filters, now)
    } else if (catalog.kind === 'vendor_activity') {
      payload = await buildVendorActivityReport(orgId, filters, now)
    } else if (catalog.kind === 'support_ticket_summary') {
      payload = await buildSupportTicketSummaryReport(orgId, filters, now)
    } else if (catalog.kind === 'pm_plan') {
      payload = await buildPmPlanReport(orgId, filters, now)
    } else if (catalog.kind === 'meter_reading') {
      payload = await buildMeterReadingReport(orgId, filters)
    } else if (catalog.kind === 'task') {
      payload = await buildTaskReport(orgId, filters)
    } else if (catalog.kind === 'warranty') {
      payload = await buildWarrantyReport(orgId, filters, now)
    } else if (catalog.kind === 'equipment') {
      payload = await buildEquipmentReport(orgId, filters)
    } else {
      payload = await buildLogReport(orgId, catalog, filters, now)
    }

    const locationName = filters.locationId
      ? (locations.find((loc) => loc.id === filters.locationId)?.name || null)
      : null

    const rows = payload.rows || []
    const truncated = !forExport && rows.length >= maxRows

    const baseColumns = columnsForReport(catalog.kind)
    const dynamicColumns = Array.isArray(payload.dynamic_columns) ? payload.dynamic_columns : []

    return {
      key: catalog.key,
      title: catalog.title,
      kind: catalog.kind,
      org_name: orgName,
      generated_at: now.toISOString(),
      columns: dynamicColumns.length ? [...baseColumns, ...dynamicColumns] : baseColumns,
      filters: {
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
        location_id: filters.locationId,
        location_name: locationName,
        search: query.search || '',
        can_select_location: !resolveReportLocationFilter(session, null),
      },
      locations: locations.map((loc) => ({ id: loc.id, name: loc.name })),
      kpis: payload.kpis,
      rows,
      charts: payload.charts || null,
      notes: payload.notes || null,
      dynamic_columns: dynamicColumns,
      status_counts: payload.status_counts || [],
      comparison_period: payload.comparison_period || null,
      total: rows.length,
      truncated,
      max_rows: maxRows,
    }
  })
}
