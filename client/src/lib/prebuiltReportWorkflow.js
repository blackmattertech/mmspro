import { formatDisplayDate } from './displayDate.js'
import { emptyPrebuiltFilters } from './prebuiltReportCatalog.js'

export function parsePrebuiltFiltersParam(raw, report = null) {
  if (!raw) return emptyPrebuiltFilters(undefined, report)
  try {
    const parsed = JSON.parse(raw)
    return { ...emptyPrebuiltFilters(undefined, report), ...parsed }
  } catch {
    return emptyPrebuiltFilters(undefined, report)
  }
}

export function encodePrebuiltFilters(filters) {
  return JSON.stringify(filters || {})
}

export function resolvePrebuiltStep(searchParams) {
  const step = searchParams.get('step')
  if (step === 'preview') return 'preview'
  if (step === 'configure') return 'configure'
  // Legacy links with filters only → preview
  if (searchParams.get('f')) return 'preview'
  return 'configure'
}

export function validatePrebuiltFilters(report, filters) {
  const enabled = new Set(report?.filters || [])
  if (enabled.has('date_range')) {
    if (!filters.from_date || !filters.to_date) {
      return 'Date range is required.'
    }
    if (filters.from_date > filters.to_date) {
      return 'Start date must be on or before end date.'
    }
  }
  return ''
}

export function buildPrebuiltReportQuery(filters = {}) {
  return {
    dateFrom: filters.from_date || undefined,
    dateTo: filters.to_date || undefined,
    locationId: filters.location_id || undefined,
    orderFrom: filters.order_from || undefined,
    requestType: filters.request_type || undefined,
    status: filters.status || undefined,
    executionStatus: filters.execution_status || undefined,
    priority: filters.priority || undefined,
    isBreakdown: filters.is_breakdown || undefined,
    reportedBy: filters.reported_by || undefined,
    approvedBy: filters.approved_by || undefined,
    conversionStatus: filters.conversion_status || undefined,
    assignedTo: filters.assigned_to || undefined,
    dateBasis: filters.date_basis || undefined,
    areaId: filters.area_id || undefined,
    equipmentId: filters.equipment_id || undefined,
    workCenter: filters.work_center || undefined,
    agingBucket: filters.aging_bucket || undefined,
    completionClassification: filters.completion_classification || undefined,
    sourceType: filters.source_type || undefined,
    activityTypeId: filters.activity_type_id || undefined,
    scheduleType: filters.schedule_type || undefined,
    pmPlanId: filters.pm_plan_id || undefined,
    complianceStatus: filters.compliance_status || undefined,
    meterRequired: filters.meter_required || undefined,
    assetActive: filters.asset_active || undefined,
    vendorId: filters.vendor_id || undefined,
    categoryId: filters.category_id || undefined,
    taskType: filters.task_type || undefined,
    overdueStatus: filters.overdue_status || undefined,
    expiryPeriod: filters.expiry_period || undefined,
    vendorActive: filters.vendor_active || undefined,
    slaStatus: filters.sla_status || undefined,
    resolutionStatus: filters.resolution_status || undefined,
  }
}

export function buildPrebuiltExportBody(filters = {}, columnIds = []) {
  return Object.fromEntries(
    Object.entries({
      date_from: filters.from_date,
      date_to: filters.to_date,
      location_id: filters.location_id || undefined,
      order_from: filters.order_from || undefined,
      request_type: filters.request_type || undefined,
      status: filters.status || undefined,
      execution_status: filters.execution_status || undefined,
      priority: filters.priority || undefined,
      is_breakdown: filters.is_breakdown || undefined,
      reported_by: filters.reported_by || undefined,
      approved_by: filters.approved_by || undefined,
      conversion_status: filters.conversion_status || undefined,
      assigned_to: filters.assigned_to || undefined,
      date_basis: filters.date_basis || undefined,
      area_id: filters.area_id || undefined,
      equipment_id: filters.equipment_id || undefined,
      work_center: filters.work_center || undefined,
      aging_bucket: filters.aging_bucket || undefined,
      completion_classification: filters.completion_classification || undefined,
      source_type: filters.source_type || undefined,
      activity_type_id: filters.activity_type_id || undefined,
      schedule_type: filters.schedule_type || undefined,
      pm_plan_id: filters.pm_plan_id || undefined,
      compliance_status: filters.compliance_status || undefined,
      meter_required: filters.meter_required || undefined,
      asset_active: filters.asset_active || undefined,
      vendor_id: filters.vendor_id || undefined,
      category_id: filters.category_id || undefined,
      task_type: filters.task_type || undefined,
      overdue_status: filters.overdue_status || undefined,
      expiry_period: filters.expiry_period || undefined,
      vendor_active: filters.vendor_active || undefined,
      sla_status: filters.sla_status || undefined,
      resolution_status: filters.resolution_status || undefined,
      columns: columnIds,
    }).filter(([, value]) => value != null && value !== ''),
  )
}

export function prebuiltFilterSummary(filters, filterOptions = {}) {
  const parts = []
  if (filters.from_date || filters.to_date) {
    parts.push(`${formatDisplayDate(filters.from_date)} – ${formatDisplayDate(filters.to_date)}`)
  }
  if (filters.location_id) {
    const loc = (filterOptions.locations || []).find((row) => row.value === filters.location_id)
    parts.push(`Location: ${loc?.label || filters.location_id}`)
  }
  if (filters.order_from) {
    const dept = (filterOptions.departments || []).find((row) => row.value === filters.order_from)
    parts.push(`Department: ${dept?.label || filters.order_from}`)
  }
  if (filters.date_basis) {
    const basisLabel = filters.date_basis === 'assignment'
      ? 'Assignment Date'
      : filters.date_basis === 'expiry'
        ? 'Coverage End Date'
        : filters.date_basis === 'completion'
          ? 'Completion Date'
          : filters.date_basis === 'due'
            ? 'Due Date'
            : filters.date_basis === 'breakdown'
              ? 'Breakdown Date'
              : filters.date_basis === 'created'
                ? 'Created Date'
                : filters.date_basis
    parts.push(`Date basis: ${basisLabel}`)
  }
  if (filters.status) {
    const status = (filterOptions.statuses || []).find((row) => row.value === filters.status)
    parts.push(`Status: ${status?.label || filters.status}`)
  }
  if (filters.priority) {
    const priority = (filterOptions.priorities || []).find((row) => row.value === filters.priority)
    parts.push(`Priority: ${priority?.label || filters.priority}`)
  }
  if (filters.request_type) parts.push(`Type: ${filters.request_type}`)
  if (filters.conversion_status) parts.push(`Conversion: ${filters.conversion_status}`)
  if (filters.source_type) parts.push(`Source: ${filters.source_type}`)
  if (filters.aging_bucket) parts.push(`Aging: ${filters.aging_bucket}`)
  if (filters.completion_classification) parts.push(`Completion: ${filters.completion_classification}`)
  if (filters.is_breakdown) parts.push(`Breakdown: ${filters.is_breakdown}`)
  if (filters.equipment_id) {
    const eq = (filterOptions.equipment || []).find((row) => row.id === filters.equipment_id)
    parts.push(`Equipment: ${eq ? (eq.code ? `${eq.code} — ${eq.name}` : eq.name) : filters.equipment_id}`)
  }
  if (filters.assigned_to) {
    const tech = (filterOptions.assigned_to || []).find((row) => row.value === filters.assigned_to)
    parts.push(`Assigned: ${tech?.label || filters.assigned_to}`)
  }
  if (filters.category_id) {
    const category = (filterOptions.categories || []).find((row) => row.value === filters.category_id)
    parts.push(`Category: ${category?.label || filters.category_id}`)
  }
  if (filters.task_type) {
    const taskType = (filterOptions.task_types || []).find((row) => row.value === filters.task_type)
    parts.push(`Task type: ${taskType?.label || filters.task_type}`)
  }
  if (filters.overdue_status) {
    const overdue = (filterOptions.overdue_statuses || []).find((row) => row.value === filters.overdue_status)
    parts.push(`Overdue: ${overdue?.label || filters.overdue_status}`)
  }
  if (filters.expiry_period) {
    const period = (filterOptions.expiry_periods || []).find((row) => row.value === filters.expiry_period)
    parts.push(`Expiry period: ${period?.label || filters.expiry_period}`)
  }
  if (filters.vendor_id) {
    const vendor = (filterOptions.vendors || []).find((row) => row.value === filters.vendor_id)
    parts.push(`Vendor: ${vendor?.label || filters.vendor_id}`)
  }
  if (filters.vendor_active) {
    const status = (filterOptions.vendor_statuses || []).find((row) => row.value === filters.vendor_active)
    parts.push(`Vendor status: ${status?.label || filters.vendor_active}`)
  }
  if (filters.sla_status) {
    const sla = (filterOptions.sla_statuses || []).find((row) => row.value === filters.sla_status)
    parts.push(`SLA: ${sla?.label || filters.sla_status}`)
  }
  if (filters.resolution_status) {
    const resolution = (filterOptions.resolution_statuses || []).find((row) => row.value === filters.resolution_status)
    parts.push(`Resolution: ${resolution?.label || filters.resolution_status}`)
  }
  if (filters.reported_by) {
    const requester = (filterOptions.reported_by || []).find((row) => row.value === filters.reported_by)
    parts.push(`Requester: ${requester?.label || filters.reported_by}`)
  }
  if (filters.area_id) {
    parts.push(`Area: ${filters.area_id}`)
  }
  if (filters.work_center) parts.push(`Work center: ${filters.work_center}`)
  if (filters.asset_active) {
    const status = (filterOptions.asset_statuses || []).find((row) => row.value === filters.asset_active)
    parts.push(`Asset status: ${status?.label || filters.asset_active}`)
  }
  if (filters.meter_required) {
    const meter = (filterOptions.meter_required_options || []).find((row) => row.value === filters.meter_required)
    parts.push(`Meter: ${meter?.label || filters.meter_required}`)
  }
  return parts.join(' · ')
}

export function prebuiltOutputItems(report) {
  const detail = report?.categoryTitle
    ? `${report.categoryTitle.replace(/s$/, '')} Details`
    : 'Detailed Report List'
  return [
    { key: 'kpis', label: 'Summary KPIs' },
    { key: 'charts', label: 'Analytics Charts' },
    { key: 'table', label: detail },
  ]
}

export function openPrebuiltReportWindow(path) {
  const opened = window.open(path, '_blank', 'noopener,noreferrer')
  return Boolean(opened)
}
