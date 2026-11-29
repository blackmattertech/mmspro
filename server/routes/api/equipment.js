import { Router } from 'express'
import { verifyAuth } from '../../middleware/auth.js'
import { requireOrgAccess, assertOrgOwnership } from '../../middleware/orgAccess.js'
import {
  requireModulePermission,
  requireAnyModulePermission,
  loadOrgPermissions,
} from '../../middleware/modulePermission.js'
import {
  resolveLocationFilter,
  resolveDepartmentFilter,
  assertLocationAccess,
  coerceScopedLocationId,
} from '../../lib/orgPermissions.js'
import {
  listEquipment,
  getEquipmentDetail,
  createEquipment,
  updateEquipment,
  deleteEquipment,
  findEquipmentByScan,
  listEquipmentColumnValues,
  deriveEquipmentIdentity,
} from '../../lib/equipmentService.js'
import { loadOrgFields } from '../../lib/equipmentFieldService.js'
import { enforceEquipmentCloneOnCreate } from '../../lib/masterClone.js'
import {
  buildEquipmentQrLabels,
  createLabelSize,
  deleteLabelSize,
  listEquipmentIdentityValues,
  listLabelSizes,
  queryEquipmentLabels,
  resolveLabelPaper,
} from '../../lib/equipmentLabelService.js'
import { buildEquipmentTemplate } from '../../lib/equipmentBulkService.js'
import { bufferFromBase64Upload } from '../../lib/excelTemplate.js'
import { enqueueOrRunBulkImport, sendBulkImportResponse, wantsSyncImport } from '../../lib/bulkImportEnqueue.js'
import { parseListControls, sendExcel } from '../../lib/listQuery.js'
import { cumulativeFromOffset } from '../../shared/meterCycle.js'
import { listEquipmentPickerCatalog } from '../../lib/workRequestService.js'

const router = Router()

const canRead = requireModulePermission('equipment', 'read')
const canReadPicker = requireAnyModulePermission([
  ['equipment', 'read'],
  ['work_orders_scheduled', 'read'],
  ['work_orders', 'read'],
  ['work_orders', 'create'],
  ['work_orders_manual', 'read'],
  ['work_orders_manual', 'create'],
  ['work_request_create', 'read'],
  ['work_request_create', 'create'],
])
const canCreate = requireModulePermission('equipment', 'create')
const canUpdate = requireModulePermission('equipment', 'update')
const canDelete = requireModulePermission('equipment', 'delete')

router.use(verifyAuth, requireOrgAccess, loadOrgPermissions)

function parsePagination(query) {
  const rawLimit = Number(query.limit)
  const rawOffset = Number(query.offset)
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, rawLimit)) : 50
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0
  return { limit, offset }
}

router.get('/column-values', canReadPicker, async (req, res) => {
  try {
    const fieldId = String(req.query.field_id || '').trim()
    if (!fieldId) {
      res.status(400).json({ error: 'field_id is required' })
      return
    }
    const values = await listEquipmentColumnValues(req.userProfile.org_id, fieldId)
    res.json({ values })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.get('/catalog', canReadPicker, async (req, res) => {
  try {
    const locationId = resolveLocationFilter(req.orgPermissions, req.query.location_id)
    const catalog = await listEquipmentPickerCatalog(req.userProfile.org_id, {
      departmentId: req.query.department_id || null,
      locationId,
      search: req.query.search || null,
      limit: Number(req.query.limit) || 200,
    })
    res.json(catalog)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.get('/', canReadPicker, async (req, res) => {
  try {
    const page = parsePagination(req.query)
    const locationId = resolveLocationFilter(req.orgPermissions, req.query.location_id)
    const controls = parseListControls(req.query)
    const limit = controls.exportCsv ? 5000 : page.limit
    const offset = controls.exportCsv ? 0 : page.offset
    const departmentId = resolveDepartmentFilter(req.orgPermissions, req.query.department_id)
    const rows = await listEquipment(req.userProfile.org_id, {
      locationId,
      departmentId,
      areaId: req.query.area_id || null,
      search: req.query.search || null,
      filters: controls.filters,
      sortBy: req.query.sort_by || 'name_asc',
      limit,
      offset,
    })
    if (controls.exportCsv) {
      await sendExcel(res, 'assets.xlsx', rows.items || rows || [], [
        { label: 'Name', value: (row) => row.name },
        { label: 'Code', value: (row) => row.code },
        { label: 'QR code', value: (row) => row.qr_code },
        { label: 'Location', value: (row) => row.org_locations?.name || row.location_name || '' },
        { label: 'Department', value: (row) => row.departments?.name || row.department_name || '' },
        { label: 'Area', value: (row) => row.areas?.name || row.area_name || '' },
        { label: 'Reading required', value: (row) => (row.reading_required ? 'Yes' : 'No') },
        { label: 'Last reading', value: (row) => row.last_meter_reading },
        {
          label: 'Cumm. Reading',
          value: (row) => (
            row.last_meter_reading == null
              ? ''
              : cumulativeFromOffset(row.meter_reading_offset, row.last_meter_reading)
          ),
        },
        { label: 'Created', value: (row) => row.created_at },
        { label: 'Updated', value: (row) => row.updated_at },
        { label: 'Status', value: (row) => (row.is_active === false ? 'Inactive' : 'Active') },
      ])
      return
    }
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/template', canCreate, async (req, res) => {
  try {
    const buffer = await buildEquipmentTemplate(req.userProfile.org_id, {
      locationId: resolveLocationFilter(req.orgPermissions, null),
    })
    res.json({
      filename: 'assets-template.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      data: buffer.toString('base64'),
    })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/bulk', canCreate, async (req, res) => {
  try {
    const buffer = bufferFromBase64Upload(req.body?.data)
    const locationId = resolveLocationFilter(req.orgPermissions, null)
    const outcome = await enqueueOrRunBulkImport({
      orgId: req.userProfile.org_id,
      userId: req.userProfile.id,
      templateKey: 'equipment',
      fileName: 'assets.xlsx',
      buffer,
      context: { locationId },
      forceSync: wantsSyncImport(req),
    })
    sendBulkImportResponse(res, outcome)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.get('/label-sizes', canRead, async (req, res) => {
  try {
    const payload = await listLabelSizes(req.userProfile.org_id)
    res.json(payload)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/label-sizes', canUpdate, async (req, res) => {
  try {
    const row = await createLabelSize(req.userProfile.org_id, req.body || {})
    res.status(201).json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.delete('/label-sizes/:sizeId', canUpdate, async (req, res) => {
  try {
    const result = await deleteLabelSize(req.userProfile.org_id, req.params.sizeId)
    res.json(result)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.get('/label-column-values', canRead, async (req, res) => {
  try {
    const locationId = resolveLocationFilter(req.orgPermissions, null)
    const values = await listEquipmentIdentityValues(
      req.userProfile.org_id,
      req.query.column,
      locationId,
    )
    res.json({ values })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/qr-labels/preview', canRead, async (req, res) => {
  try {
    const locationId = resolveLocationFilter(req.orgPermissions, null)
    const { count } = await queryEquipmentLabels(req.userProfile.org_id, {
      scopedLocationId: locationId,
      filters: req.body?.filters || {},
      sort: req.body?.sort || [],
      forPdf: false,
    })
    res.json({ count, cap: 500, over_cap: count > 500 })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/qr-labels', canRead, async (req, res) => {
  try {
    const locationId = resolveLocationFilter(req.orgPermissions, null)
    const paper = await resolveLabelPaper(req.userProfile.org_id, req.body?.paper || {})
    const label = await resolveLabelPaper(req.userProfile.org_id, req.body?.label || {}, {
      fallback: 'label-2x1',
      noun: 'label',
    })
    const { pdf, count } = await buildEquipmentQrLabels(req.userProfile.org_id, {
      scopedLocationId: locationId,
      filters: req.body?.filters || {},
      sort: req.body?.sort || [],
      paper,
      label,
      copies: req.body?.copies,
      print_fields: req.body?.print_fields,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="asset-qr-labels.pdf"')
    res.setHeader('X-Label-Count', String(count))
    res.send(pdf)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.get('/lookup', canRead, async (req, res) => {
  try {
    const row = await findEquipmentByScan(req.userProfile.org_id, req.query.code)
    if (!row) {
      return res.status(404).json({ error: 'This code is not an asset record in your organization.' })
    }
    assertLocationAccess(req.orgPermissions, row.location_id)
    const detail = await getEquipmentDetail(req.userProfile.org_id, row.id)
    res.json(detail)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.get('/:id', canRead, assertOrgOwnership('equipment'), async (req, res) => {
  try {
    const row = await getEquipmentDetail(req.userProfile.org_id, req.params.id)
    if (!row) return res.status(404).json({ error: 'Asset not found' })
    assertLocationAccess(req.orgPermissions, row.location_id)
    res.json(row)
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/', canCreate, async (req, res) => {
  if (req.body?.clone_of_id) {
    const orgId = req.userProfile.org_id
    let fields
    try {
      fields = await loadOrgFields(orgId)
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message })
    }
    const proceed = await enforceEquipmentCloneOnCreate({
      res,
      body: req.body,
      loadSource: (id) => getEquipmentDetail(orgId, id),
      deriveCode: (body) => (
        (typeof body.code === 'string' ? body.code.trim() : '')
        || deriveEquipmentIdentity(fields, body.values).code
        || ''
      ),
      authorizeSource: (source) => assertLocationAccess(req.orgPermissions, source.location_id),
    })
    if (!proceed) return
  }

  try {
    const location_id = coerceScopedLocationId(req.orgPermissions, req.body?.location_id)
    const row = await createEquipment(req.userProfile.org_id, { ...req.body, location_id })
    res.status(201).json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.patch('/:id', canUpdate, assertOrgOwnership('equipment'), async (req, res) => {
  try {
    const existing = await getEquipmentDetail(req.userProfile.org_id, req.params.id)
    if (!existing) return res.status(404).json({ error: 'Asset not found' })
    assertLocationAccess(req.orgPermissions, existing.location_id)
    const location_id = req.body?.location_id !== undefined
      ? coerceScopedLocationId(req.orgPermissions, req.body.location_id)
      : undefined
    const row = await updateEquipment(
      req.userProfile.org_id,
      req.params.id,
      location_id !== undefined ? { ...req.body, location_id } : req.body,
    )
    res.json(row)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

router.delete('/:id', canDelete, assertOrgOwnership('equipment'), async (req, res) => {
  try {
    const existing = await getEquipmentDetail(req.userProfile.org_id, req.params.id)
    if (!existing) return res.status(404).json({ error: 'Asset not found' })
    assertLocationAccess(req.orgPermissions, existing.location_id)
    const result = await deleteEquipment(req.userProfile.org_id, req.params.id)
    res.json(result)
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message })
  }
})

export default router
