import { buildExportTable, planTable } from '../../../shared/excelLayout.js'
import { buildXlsxBytes } from './miniXlsx.js'

export function sheetNameFor(filename) {
  const cleaned = String(filename || 'Export')
    .replace(/\.(csv|xlsx)$/i, '')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
  return (cleaned || 'Export').slice(0, 31)
}

/**
 * Formatted workbook bytes for in-memory rows (no network/DOM dependencies).
 * Column defs: `{ label, id? , value?(row), kind?: 'long' | 'short' }`.
 */
export function buildClientExcelBytes(filename, rows, columns) {
  const table = buildExportTable(columns || [], rows || [])
  const plan = planTable({ headers: table.headers, rows: table.matrix, kinds: table.kinds })
  return buildXlsxBytes({
    sheetName: sheetNameFor(filename),
    headers: table.headers,
    rows: table.matrix,
    plan,
  })
}
