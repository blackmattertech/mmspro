import ExcelJS from 'exceljs'
import {
  XLSX_CONTENT_TYPE,
  fillExportSheet,
  formatSheet,
} from '../shared/excelLayout.js'

export { XLSX_CONTENT_TYPE, formatSheet }
export {
  headerCellStyle,
  dataCellStyle,
  normalizeCellValue,
} from '../shared/excelLayout.js'

const DEFAULT_SHEET_NAME = 'Export'

function safeSheetName(name) {
  const cleaned = String(name || DEFAULT_SHEET_NAME).replace(/[\\/?*[\]:]/g, ' ').trim()
  return (cleaned || DEFAULT_SHEET_NAME).slice(0, 31)
}

/** `report.csv` / `report` -> `report.xlsx` */
export function xlsxFilename(name, fallback = 'export') {
  const base = String(name || fallback)
    .replace(/["\r\n]/g, '')
    .trim()
    .replace(/\.(csv|xlsx)$/i, '')
  return `${base || fallback}.xlsx`
}

export function createWorkbook() {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'MMS Pro'
  workbook.created = new Date()
  return workbook
}

/**
 * Build a formatted single-sheet workbook.
 * Column defs: `{ label, id? , value?(row), kind?: 'long' | 'short' }`.
 */
export async function buildExportWorkbook({
  sheetName = DEFAULT_SHEET_NAME,
  columns = [],
  rows = [],
  titleRows = [],
  utc = true,
} = {}) {
  const workbook = createWorkbook()
  const sheet = workbook.addWorksheet(safeSheetName(sheetName))
  fillExportSheet(sheet, columns, rows, { utc, titleRows })
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

/** Drop-in replacement for the former `sendCsv(res, filename, rows, columns)`. */
export async function sendExcel(res, filename, rows, columns, options = {}) {
  try {
    const buffer = await buildExportWorkbook({
      sheetName: options.sheetName || String(filename || '').replace(/\.(csv|xlsx)$/i, '').replace(/[-_]+/g, ' '),
      columns,
      rows,
      utc: options.utc ?? true,
    })
    const name = xlsxFilename(filename)
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE)
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`)
    res.setHeader('Cache-Control', 'no-store')
    res.send(buffer)
  } catch (err) {
    // Handlers call this without a surrounding try/catch; never leave a rejection unhandled.
    console.error('[excel-export] failed to build workbook:', err?.message || err)
    if (!res.headersSent) res.status(500).json({ error: 'Failed to build the Excel export' })
  }
}
