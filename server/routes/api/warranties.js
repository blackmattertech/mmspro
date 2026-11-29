import { Router } from 'express'
import { verifyAuth } from '../../middleware/auth.js'
import { requireOrgAccess, assertOrgOwnership } from '../../middleware/orgAccess.js'
import {
  requireModulePermission,
  loadOrgPermissions,
} from '../../middleware/modulePermission.js'
import {
  listWarranties,
  getWarrantyDetail,
  createWarranty,
  updateWarranty,
  listWarrantyResponsibleEmployees,
  deleteWarranty,
  addWarrantyDocument,
  updateWarrantyDocument,
  deleteWarrantyDocument,
} from '../../lib/warrantyService.js'
import {
  buildWarrantiesTemplate,
  bulkImportWarranties,
} from '../../lib/warrantyBulkService.js'
import { bufferFromBase64Upload, excelFilePayload } from '../../lib/excelTemplate.js'
import { enqueueOrRunBulkImport, sendBulkImportResponse, wantsSyncImport } from '../../lib/bulkImportEnqueue.js'
import { parseListControls, sendExcel } from '../../lib/listQuery.js'
import { getScopedDepartmentId } from '../../lib/orgPermissions.js'

const router = Router()

const canRead = requireModulePermission('warranty_manager', 'read')
const canCreate = requireModulePermission('warranty_manager', 'create')
const canUpdate = requireModulePermission('warranty_manager', 'update')
const canDelete = requireModulePermission('warranty_manager', 'delete')

router.use(verifyAuth, requireOrgAccess, loadOrgPermissions)

function parsePagination(query) {
  const rawLimit = Number(query.limit)
  const rawOffset = Number(query.offset)
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, rawLimit)) : 100
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0
  return { limit, offset }
}

router.get('/', canRead, async (req, res) => {
  try {
    const page = parsePagination(req.query)
    const controls = parseListControls(req.query)
    const rows = await listWarranties(req.userProfile.org_id, {
      search: req.query.search || null,
      filters: controls.filters,
      warrantyStatus: req.query.warranty_status || null,
      expiring: {
        mode: req.query.expiring_mode || null,
        minDays: req.query.expiring_min_days,
        maxDays: req.query.expiring_max_days,
        dateFrom: req.query.expiring_date_from || null,
        dateTo: req.query.expiring_date_to || null,
      },
      limit: controls.exportCsv ? 5000 : page.limit,
      offset: controls.exportCsv ? 0 : page.offset,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'warranties.xlsx', rows.items || rows || [], [
        { label: 'S.No', value: (row) => row.serial_number },
        { label: 'Make', value: (row) => row.make },
        { label: 'Vendor', value: (row) => row.vendor },
        { label: 'PO number', value: (row) => row.po_number },
        { label: 'PO date', value: (row) => row.po_date },
        { label: 'Invoice number', value: (row) => row.invoice_number },
        { label: 'Invoice date', value: (row) => row.invoice_date },
        { label: 'Warranty start', value: (row) => row.warranty_start },
        { label: 'Warranty end', value: (row) => row.warranty_end },
        { label: 'Period (months)', value: (row) => row.warranty_period_months },
        { label: 'Contact', value: (row) => row.contact_name },
        { label: 'Contact phone', value: (row) => row.contact_phone },
        { label: 'Contact email', value: (row) => row.contact_email },
        { label: 'Total value', value: (row) => row.total_value },
        { label: 'Created', value: (row) => row.created_at },
        { label: 'Updated', value: (row) => row.updated_at },
      ])
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/responsible-employees', canRead, async (req, res) => {
  try {
    res.json(await listWarrantyResponsibleEmployees(req.userProfile.org_id, req.orgPermissions))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/template', canCreate, async (req, res) => {
  try {
    const buffer = await buildWarrantiesTemplate(req.userProfile.org_id, {
      departmentId: getScopedDepartmentId(req.orgPermissions),
    })
    res.json(excelFilePayload('warranties-template.xlsx', buffer))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/import', canCreate, async (req, res) => {
  try {
    const buffer = bufferFromBase64Upload(req.body?.data)
    const dryRun = req.body?.dry_run === true
    const departmentId = getScopedDepartmentId(req.orgPermissions)
    // Preview stays synchronous for the confirm UX
    if (dryRun) {
      const result = await bulkImportWarranties(req.userProfile.org_id, buffer, {
        dryRun: true,
        departmentId,
      })
      res.json(result)
      return
    }
    const outcome = await enqueueOrRunBulkImport({
      orgId: req.userProfile.org_id,
      userId: req.userProfile.id,
      templateKey: 'warranties',
      fileName: 'warranties.xlsx',
      buffer,
      context: { dryRun: false, departmentId },
      forceSync: wantsSyncImport(req),
    })
    sendBulkImportResponse(res, outcome)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.get('/:id', canRead, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const row = await getWarrantyDetail(req.userProfile.org_id, req.params.id)
    if (!row) return res.status(404).json({ error: 'Warranty not found' })
    res.json(row)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/', canCreate, async (req, res) => {
  try {
    const row = await createWarranty(req.userProfile.org_id, req.body, {
      profileId: req.userProfile.id,
      session: req.orgPermissions,
    })
    res.status(201).json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/:id', canUpdate, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const row = await updateWarranty(req.userProfile.org_id, req.params.id, req.body, {
      session: req.orgPermissions,
    })
    res.json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.delete('/:id', canDelete, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const result = await deleteWarranty(req.userProfile.org_id, req.params.id)
    res.json(result)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.post('/:id/documents', canUpdate, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const row = await addWarrantyDocument(req.userProfile.org_id, req.params.id, req.body)
    res.status(201).json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/:id/documents/:documentId', canUpdate, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const row = await updateWarrantyDocument(
      req.userProfile.org_id,
      req.params.id,
      req.params.documentId,
      req.body,
    )
    res.json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.delete('/:id/documents/:documentId', canUpdate, assertOrgOwnership('warranties'), async (req, res) => {
  try {
    const result = await deleteWarrantyDocument(
      req.userProfile.org_id,
      req.params.id,
      req.params.documentId,
    )
    res.json(result)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

export default router
