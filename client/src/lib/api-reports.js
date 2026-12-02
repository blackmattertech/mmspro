import { apiFetch, apiFetchBlob } from './api'
import { listQueryParams } from './listResponse'

export function reportsFetch(path, options = {}) {
  return apiFetch(`/api/reports${path}`, options)
}

function reportsBlob(path, body) {
  const acceptsXlsx = /\/xlsx(?:\?|$)/i.test(path)
  return apiFetchBlob(`/api/reports${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // CORS-safelisted Accept selects binary on new servers; old servers ignore it and keep JSON.
      Accept: acceptsXlsx
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/pdf',
    },
    body: JSON.stringify(body || {}),
  })
}

export function getReportFilters(reportKey) {
  return reportsFetch(`/filters${listQueryParams({
    report_key: reportKey || undefined,
  })}`)
}

export function getReport(key, {
  dateFrom,
  dateTo,
  locationId,
  search,
  orderType,
  orderFrom,
  orderTo,
  facilityId,
  equipmentId,
  catalogFilters,
  priority,
  status,
  executionStatus,
  requestType,
  isBreakdown,
  conversionStatus,
  approvedBy,
  jobNature,
  createdBy,
  reportedBy,
  assignedTo,
  dateBasis,
  areaId,
  workCenter,
  agingBucket,
  completionClassification,
  sourceType,
  activityTypeId,
  scheduleType,
  pmPlanId,
  complianceStatus,
  meterRequired,
  assetActive,
  vendorId,
  categoryId,
  taskType,
  overdueStatus,
  expiryPeriod,
  vendorActive,
  slaStatus,
  resolutionStatus,
} = {}) {
  const catalogJson = catalogFilters && typeof catalogFilters === 'object'
    && Object.keys(catalogFilters).length
    ? JSON.stringify(catalogFilters)
    : undefined
  return reportsFetch(`/${encodeURIComponent(key)}${listQueryParams({
    date_from: dateFrom,
    date_to: dateTo,
    location_id: locationId && locationId !== 'all' ? locationId : undefined,
    facility_id: facilityId && facilityId !== 'all' ? facilityId : undefined,
    search,
    order_type: orderType || undefined,
    order_from: orderFrom || undefined,
    order_to: orderTo || undefined,
    equipment_id: equipmentId || undefined,
    catalog_filters: catalogJson,
    priority: priority || undefined,
    status: status || undefined,
    execution_status: executionStatus || undefined,
    request_type: requestType || undefined,
    is_breakdown: isBreakdown || undefined,
    conversion_status: conversionStatus || undefined,
    approved_by: approvedBy || undefined,
    job_nature: jobNature || undefined,
    created_by: createdBy || undefined,
    reported_by: reportedBy || undefined,
    assigned_to: assignedTo || undefined,
    date_basis: dateBasis || undefined,
    area_id: areaId || undefined,
    work_center: workCenter || undefined,
    aging_bucket: agingBucket || undefined,
    completion_classification: completionClassification || undefined,
    source_type: sourceType || undefined,
    activity_type_id: activityTypeId || undefined,
    schedule_type: scheduleType || undefined,
    pm_plan_id: pmPlanId || undefined,
    compliance_status: complianceStatus || undefined,
    meter_required: meterRequired || undefined,
    asset_active: assetActive || undefined,
    vendor_id: vendorId || undefined,
    category_id: categoryId || undefined,
    task_type: taskType || undefined,
    overdue_status: overdueStatus || undefined,
    expiry_period: expiryPeriod || undefined,
    vendor_active: vendorActive || undefined,
    sla_status: slaStatus || undefined,
    resolution_status: resolutionStatus || undefined,
  })}`)
}

export function downloadReportPdf(key, body) {
  return reportsBlob(`/${encodeURIComponent(key)}/pdf`, body)
}

export function downloadReportXlsx(key, body) {
  return reportsBlob(`/${encodeURIComponent(key)}/xlsx`, body)
}

export function generateReadyReport(key, body) {
  return reportsFetch(`/${encodeURIComponent(key)}/ready`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function listReadyReports({ reportKey } = {}) {
  return reportsFetch(`/ready${listQueryParams({
    report_key: reportKey || undefined,
  })}`).then((data) => data?.items || [])
}

export function downloadReadyReportFile(id, format = 'pdf') {
  return reportsFetch(`/ready/${encodeURIComponent(id)}/download${listQueryParams({
    format,
  })}`).then(async (file) => {
    const { downloadBase64File } = await import('./fileDownload.js')
    downloadBase64File(file)
    return file
  })
}

export function deleteReadyReport(id) {
  return reportsFetch(`/ready/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function sendReportNow(key, body) {
  return reportsFetch(`/${encodeURIComponent(key)}/send`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function listCustomReports(key) {
  return reportsFetch(`/${encodeURIComponent(key)}/custom`)
}

export function listAllCustomReports() {
  return reportsFetch('/customs')
}

export function getCustomReport(id) {
  return reportsFetch(`/custom/${encodeURIComponent(id)}`)
}

export function createCustomReport(key, body) {
  return reportsFetch(`/${encodeURIComponent(key)}/custom`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateCustomReport(id, body) {
  return reportsFetch(`/custom/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function deleteCustomReport(id) {
  return reportsFetch(`/custom/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function listAllReportSchedules() {
  return reportsFetch('/schedules')
}

export function listReportSchedules(key) {
  return reportsFetch(`/${encodeURIComponent(key)}/schedules`)
}

export function previewReportEmail(key, body) {
  return reportsFetch(`/${encodeURIComponent(key)}/email-preview`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function createReportSchedule(key, body) {
  return reportsFetch(`/${encodeURIComponent(key)}/schedules`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateReportSchedule(id, body) {
  return reportsFetch(`/schedules/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function deleteReportSchedule(id) {
  return reportsFetch(`/schedules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function sendReportScheduleNow(id) {
  return reportsFetch(`/schedules/${encodeURIComponent(id)}/send`, {
    method: 'POST',
  })
}
