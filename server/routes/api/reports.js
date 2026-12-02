import { Router } from 'express'
import { verifyAuth } from '../../middleware/auth.js'
import { requireOrgAccess } from '../../middleware/orgAccess.js'
import {
  loadOrgPermissions,
  requireModulePermission,
  requireAnyModulePermission,
} from '../../middleware/modulePermission.js'
import { hasModulePermission } from '../../lib/orgPermissions.js'
import { getReportCatalog, isInteractiveReportKey, isPrebuiltReportKey } from '../../lib/reportConstants.js'
import { getReportData, getReportFilterOptions } from '../../lib/reportService.js'
import { REPORT_MODULE_KEYS } from '../../lib/accessModules.js'
import {
  buildReportExport,
  deliverScheduleReport,
  emailReportExport,
  previewReportEmail,
} from '../../lib/reportDelivery.js'
import {
  createCustomReport,
  deleteCustomReport,
  getCustomReport,
  listAllCustomReports,
  listCustomReports,
  updateCustomReport,
} from '../../lib/reportCustomService.js'
import {
  createReportSchedule,
  deleteReportSchedule,
  getReportSchedule,
  listAllReportSchedules,
  listReportSchedules,
  markScheduleSentNow,
  parseEmails,
  updateReportSchedule,
} from '../../lib/reportScheduleService.js'
import {
  createReadyReport,
  deleteReadyReport,
  downloadReadyReport,
  listReadyReports,
} from '../../lib/reportReadyService.js'
import { normalizeEmailBodyText } from '../../lib/reportEmail.js'
import { sendBase64Export, sendBlobExport, wantsBlobExport } from '../../lib/exportResponse.js'
import { XLSX_CONTENT_TYPE } from '../../shared/excelLayout.js'

const router = Router()

router.use(verifyAuth, requireOrgAccess, loadOrgPermissions)

function sendError(res, err) {
  const status = err.status || 500
  res.status(status).json({ error: err.message })
}

function requireReportRead(req, res, next) {
  const catalog = getReportCatalog(req.params.key)
  if (!catalog) {
    return res.status(404).json({ error: 'Unknown report' })
  }
  req.reportCatalog = catalog
  if (isInteractiveReportKey(catalog.key) || isPrebuiltReportKey(catalog.key)) {
    return requireAnyModulePermission(REPORT_MODULE_KEYS.map((key) => [key, 'read']))(req, res, next)
  }
  return requireModulePermission(catalog.moduleKey, 'read')(req, res, next)
}

function requireCustomReportAction(action) {
  return async function requireCustomReportPermission(req, res, next) {
    try {
      if (!req.orgPermissions) {
        return res.status(403).json({ error: 'Missing organization permissions' })
      }
      if (!hasModulePermission(req.orgPermissions, 'reports_custom', action)) {
        return res.status(403).json({
          error: `You do not have permission to ${action} custom reports`,
        })
      }
      const row = await getCustomReport(req.userProfile.org_id, req.params.id)
      const catalog = getReportCatalog(row.report_key)
      if (!catalog) {
        return res.status(404).json({ error: 'Unknown report' })
      }
      req.customReport = row
      req.reportCatalog = catalog
      if (isInteractiveReportKey(catalog.key) || isPrebuiltReportKey(catalog.key)) {
        return requireAnyModulePermission(REPORT_MODULE_KEYS.map((key) => [key, 'read']))(req, res, next)
      }
      return requireModulePermission(catalog.moduleKey, 'read')(req, res, next)
    } catch (err) {
      return sendError(res, err)
    }
  }
}

function reportQueryFrom(source = {}) {
  return {
    date_from: source.date_from,
    date_to: source.date_to,
    location_id: source.location_id || source.facility_id,
    facility_id: source.facility_id || source.location_id,
    search: source.search,
    order_type: source.order_type,
    order_from: source.order_from || source.department_id,
    order_to: source.order_to,
    equipment_id: source.equipment_id,
    catalog_filters: source.catalog_filters,
    priority: source.priority,
    status: source.status || source.job_status,
    execution_status: source.execution_status,
    request_type: source.request_type,
    is_breakdown: source.is_breakdown || source.breakdown,
    conversion_status: source.conversion_status,
    approved_by: source.approved_by || source.approver,
    job_nature: source.job_nature,
    created_by: source.created_by,
    reported_by: source.reported_by || source.requester,
    assigned_to: source.assigned_to,
    date_basis: source.date_basis,
    area_id: source.area_id,
    work_center: source.work_center,
    aging_bucket: source.aging_bucket,
    completion_classification: source.completion_classification,
    source_type: source.source_type || source.work_order_source,
    activity_type_id: source.activity_type_id,
    schedule_type: source.schedule_type,
    pm_plan_id: source.pm_plan_id,
    compliance_status: source.compliance_status,
    meter_required: source.meter_required || source.reading_required,
    asset_active: source.asset_active || source.is_active,
    vendor_id: source.vendor_id,
    category_id: source.category_id,
    category: source.category || source.category_name,
    task_type: source.task_type,
    overdue_status: source.overdue_status,
    expiry_period: source.expiry_period,
    vendor_active: source.vendor_active || source.vendor_status,
    sla_status: source.sla_status,
    resolution_status: source.resolution_status,
    assignee_name: source.assignee_name || source.assigned_name,
  }
}

async function exportFromRequest(req, body = {}, formats = ['pdf', 'xlsx']) {
  return buildReportExport({
    orgId: req.userProfile.org_id,
    session: req.orgPermissions,
    reportKey: req.reportCatalog.key,
    customReportId: body.custom_report_id || undefined,
    dateFrom: body.date_from,
    dateTo: body.date_to,
    search: body.search,
    locationId: body.location_id || body.facility_id,
    filters: reportQueryFrom(body),
    columns: body.columns,
    formats,
  })
}

router.get('/custom/:id', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const row = await getCustomReport(req.userProfile.org_id, req.params.id)
    res.json(row)
  } catch (err) {
    sendError(res, err)
  }
})

router.patch('/custom/:id', requireCustomReportAction('update'), async (req, res) => {
  try {
    const row = await updateCustomReport(req.userProfile.org_id, req.params.id, req.body || {})
    res.json(row)
  } catch (err) {
    sendError(res, err)
  }
})

router.delete('/custom/:id', requireCustomReportAction('delete'), async (req, res) => {
  try {
    const result = await deleteCustomReport(req.userProfile.org_id, req.params.id)
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
})

router.patch('/schedules/:id', requireModulePermission('reports_schedules', 'update'), async (req, res) => {
  try {
    const row = await updateReportSchedule(req.userProfile.org_id, req.params.id, req.body || {})
    res.json(row)
  } catch (err) {
    sendError(res, err)
  }
})

router.delete('/schedules/:id', requireModulePermission('reports_schedules', 'delete'), async (req, res) => {
  try {
    const result = await deleteReportSchedule(req.userProfile.org_id, req.params.id)
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
})

router.post('/schedules/:id/send', requireModulePermission('reports_send', 'create'), async (req, res) => {
  try {
    const schedule = await getReportSchedule(req.userProfile.org_id, req.params.id)
    await deliverScheduleReport(schedule)
    await markScheduleSentNow(schedule.id)
    res.json({ ok: true })
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/filters', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const data = await getReportFilterOptions(
      req.userProfile.org_id,
      req.orgPermissions,
      { reportKey: req.query.report_key || req.query.key },
    )
    res.json(data)
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/customs', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const items = await listAllCustomReports(req.userProfile.org_id)
    res.json({ items })
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/schedules', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const items = await listAllReportSchedules(req.userProfile.org_id)
    res.json({ items })
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/ready', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const canDeleteAny = hasModulePermission(req.orgPermissions, 'reports_ready', 'delete')
    const items = await listReadyReports(req.userProfile.org_id, {
      profileId: req.userProfile.id,
      canDeleteAny,
      reportKey: req.query.report_key || null,
    })
    res.json({ items })
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/ready/:id/download', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const file = await downloadReadyReport(
      req.userProfile.org_id,
      req.params.id,
      req.query.format || 'pdf',
    )
    res.json(file)
  } catch (err) {
    sendError(res, err)
  }
})

router.delete('/ready/:id', requireAnyModulePermission(
  REPORT_MODULE_KEYS.map((key) => [key, 'read']),
), async (req, res) => {
  try {
    const canDeleteAny = hasModulePermission(req.orgPermissions, 'reports_ready', 'delete')
    const result = await deleteReadyReport(req.userProfile.org_id, req.params.id, {
      profileId: req.userProfile.id,
      canDeleteAny,
    })
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/:key', requireReportRead, async (req, res) => {
  try {
    const data = await getReportData(
      req.userProfile.org_id,
      req.orgPermissions,
      req.params.key,
      reportQueryFrom(req.query),
    )
    res.json(data)
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/:key/custom', requireReportRead, async (req, res) => {
  try {
    const items = await listCustomReports(req.userProfile.org_id, req.params.key)
    res.json({ items })
  } catch (err) {
    sendError(res, err)
  }
})

router.post('/:key/custom', requireReportRead, requireModulePermission('reports_custom', 'create'), async (req, res) => {
  try {
    const row = await createCustomReport(req.userProfile.org_id, req.params.key, req.body || {})
    res.status(201).json(row)
  } catch (err) {
    sendError(res, err)
  }
})

function attachmentFilename(name, fallback) {
  const safe = String(name || fallback || 'download')
    .replace(/["\r\n]/g, '')
    .trim() || fallback || 'download'
  return safe
}

router.post('/:key/pdf', requireReportRead, async (req, res) => {
  try {
    const bundle = await exportFromRequest(req, req.body || {}, ['pdf'])
    const filename = attachmentFilename(bundle.pdfFilename, 'report.pdf')
    const payload = {
      buffer: bundle.pdf,
      filename,
      contentType: 'application/pdf',
    }
    if (wantsBlobExport(req)) sendBlobExport(res, payload)
    else sendBase64Export(res, payload)
  } catch (err) {
    sendError(res, err)
  }
})

async function sendReportXlsx(req, res) {
  try {
    const bundle = await exportFromRequest(req, req.body || {}, ['xlsx'])
    const filename = attachmentFilename(bundle.xlsxFilename, 'report.xlsx')
    const payload = {
      buffer: bundle.xlsx,
      filename,
      contentType: XLSX_CONTENT_TYPE,
    }
    if (wantsBlobExport(req)) sendBlobExport(res, payload)
    else sendBase64Export(res, payload)
  } catch (err) {
    sendError(res, err)
  }
}

router.post('/:key/xlsx', requireReportRead, sendReportXlsx)
// Deprecated alias: older clients still call /csv; they now receive the formatted Excel file.
router.post('/:key/csv', requireReportRead, sendReportXlsx)

router.post('/:key/ready', requireReportRead, requireModulePermission('reports_ready', 'create'), async (req, res) => {
  try {
    const row = await createReadyReport({
      orgId: req.userProfile.org_id,
      profileId: req.userProfile.id,
      session: req.orgPermissions,
      reportKey: req.reportCatalog.key,
      body: req.body || {},
    })
    res.status(201).json(row)
  } catch (err) {
    sendError(res, err)
  }
})

router.post('/:key/send', requireReportRead, requireModulePermission('reports_send', 'create'), async (req, res) => {
  try {
    const body = req.body || {}
    const emails = parseEmails(body.emails)
    const bundle = await exportFromRequest(req, body)
    const result = await emailReportExport(bundle, emails, {
      customBodyText: normalizeEmailBodyText(body.email_body_text),
    })
    res.json({ ok: true, ...result })
  } catch (err) {
    sendError(res, err)
  }
})

router.post('/:key/email-preview', requireReportRead, async (req, res) => {
  try {
    const body = req.body || {}
    const preview = await previewReportEmail({
      orgId: req.userProfile.org_id,
      session: req.orgPermissions,
      reportKey: req.reportCatalog.key,
      customReportId: body.custom_report_id || undefined,
      dateFrom: body.date_from,
      dateTo: body.date_to,
      dateWindow: body.date_window,
      locationId: body.location_id || body.facility_id,
      search: body.search,
      filters: reportQueryFrom(body),
      columns: body.columns,
      customBodyText: normalizeEmailBodyText(body.email_body_text),
    })
    res.json({
      subject: preview.subject,
      html: preview.htmlContent,
      text: preview.textContent,
    })
  } catch (err) {
    sendError(res, err)
  }
})

router.get('/:key/schedules', requireReportRead, async (req, res) => {
  try {
    const items = await listReportSchedules(req.userProfile.org_id, req.params.key)
    res.json({ items })
  } catch (err) {
    sendError(res, err)
  }
})

router.post('/:key/schedules', requireReportRead, requireModulePermission('reports_schedules', 'create'), async (req, res) => {
  try {
    const row = await createReportSchedule(req.userProfile.org_id, req.params.key, req.body || {})
    res.status(201).json(row)
  } catch (err) {
    sendError(res, err)
  }
})

export default router
