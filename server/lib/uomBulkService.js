import { supabaseAdmin } from '../services/supabase.js'
import { buildWorkbook, loadExcelWorkbook, readTemplateRows } from './excelTemplate.js'
import {
  lookupUomKey,
  normalizeUomCategory,
  normalizeUomCode,
  normalizeUomName,
} from './uomMaster.js'

/** Required columns. Category is optional so older template files still import. */
const TEMPLATE_COLUMNS = ['Code', 'Name', 'Active']
const TEMPLATE_EXTRA_COLUMNS = ['Category']
const TEMPLATE_HEADERS = ['Code', 'Name', 'Category', 'Active']

export function parseUomActive(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return true
  if (['yes', 'y', 'true', '1', 'active'].includes(raw)) return true
  if (['no', 'n', 'false', '0', 'inactive'].includes(raw)) return false
  const err = new Error('Active must be Yes or No')
  err.status = 400
  throw err
}

export function parseUomBulkRow(rowValues = {}) {
  return {
    code: normalizeUomCode(rowValues.Code),
    name: normalizeUomName(rowValues.Name),
    category: normalizeUomCategory(rowValues.Category),
    is_active: parseUomActive(rowValues.Active),
  }
}

export function buildUomsTemplate() {
  return buildWorkbook(
    TEMPLATE_HEADERS,
    [{ header: 'Active', values: ['Yes', 'No'] }],
    {
      sampleRow: {
        Code: 'NOS',
        Name: 'Numbers',
        Category: 'Count Units',
        Active: 'Yes',
      },
    },
  )
}

export async function importUoms(orgId, buffer) {
  const workbook = await loadExcelWorkbook(buffer)
  const rows = readTemplateRows(workbook, TEMPLATE_COLUMNS, {
    extraColumns: TEMPLATE_EXTRA_COLUMNS,
  })

  const { data: existing, error } = await supabaseAdmin
    .from('org_uoms')
    .select('id, code, name, category, is_active')
    .eq('org_id', orgId)
  if (error) throw error

  const byCode = new Map()
  for (const row of existing || []) byCode.set(lookupUomKey(row.code), row)

  const results = { created: 0, updated: 0, failed: 0, errors: [] }
  const upsertByCode = new Map()

  for (const { rowNumber, rowValues } of rows) {
    try {
      const parsed = parseUomBulkRow(rowValues)
      const key = parsed.code
      const current = byCode.get(key)

      // Preserve created vs updated semantics based on whether the row existed at first sight.
      if (current) results.updated += 1
      else results.created += 1

      // Ensure repeated codes within the same import become "updated".
      byCode.set(key, { ...(current || {}), ...parsed })

      upsertByCode.set(key, {
        org_id: orgId,
        code: key,
        name: parsed.name,
        category: parsed.category,
        is_active: parsed.is_active,
      })
    } catch (err) {
      results.failed += 1
      results.errors.push({ row: rowNumber, message: err.message || 'Could not import this row' })
    }
  }

  if (upsertByCode.size) {
    const upsertRows = [...upsertByCode.values()]
    const { error: upsertError } = await supabaseAdmin
      .from('org_uoms')
      .upsert(upsertRows, { onConflict: 'org_id,code' })
    if (upsertError) throw upsertError
  }

  const parts = []
  if (results.created) parts.push(`${results.created} unit(s) created`)
  if (results.updated) parts.push(`${results.updated} unit(s) updated`)
  if (results.failed) parts.push(`${results.failed} row(s) failed`)
  results.summary = parts.join(', ') || 'No units imported'
  return results
}
