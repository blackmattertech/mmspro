import { columnsForReport, formatReportValue, isDynamicReportColumnId } from './reportConstants.js'
import { formatDisplayDate } from './displayDate.js'
import { createWorkbook } from './excelExport.js'
import { EXCEL_FONT_NAME, fillExportSheet } from '../shared/excelLayout.js'

const LONG_COLUMN_ID = /(description|remarks?|notes?|instructions?|reason|comments?|details?|work_done|root_cause|action_taken|special_tools|safety|dos_and_donts|lessons|materials|labour$)/i
/** Columns exported as real numbers so Excel can sort / sum them. */
const NUMERIC_COLUMN_IDS = new Set([
  'hours',
  'breakdown_hours',
  'breakdown_duration_hours',
  'vendor_expense',
  'labour_count',
])

export function orderedReportColumns(kind, selected = [], extraDefs = []) {
  const allowed = columnsForReport(kind)
  const byId = new Map(allowed.map((col) => [col.id, col]))
  for (const col of extraDefs || []) {
    if (col?.id) byId.set(col.id, col)
  }
  const list = (Array.isArray(selected) ? selected : [])
    .map((item) => {
      if (item && typeof item === 'object' && item.id) {
        return byId.get(item.id) || item
      }
      return byId.get(item)
    })
    .filter((col) => col?.id && (byId.has(col.id) || isDynamicReportColumnId(col.id)))
  return list.length ? list : allowed
}

function exportCellValue(columnId, value) {
  if (NUMERIC_COLUMN_IDS.has(columnId)) {
    const n = Number(value)
    if (value !== '' && value != null && Number.isFinite(n)) return n
  }
  return formatReportValue(columnId, value)
}

/**
 * Formatted Excel workbook for a report: title block, then a standard table
 * (bold grey header, auto-fit short columns, wrapped long text).
 */
export async function buildReportXlsx({
  kind,
  columns = [],
  rows = [],
  extraDefs = [],
  title = '',
  period = '',
}) {
  const defs = Array.isArray(columns) && columns[0] && typeof columns[0] === 'object' && columns[0].id && columns[0].label
    ? columns
    : orderedReportColumns(kind, columns, extraDefs)
  const sheetColumns = defs.map((col) => ({
    label: col.label,
    kind: col.kind || (LONG_COLUMN_ID.test(String(col.id)) ? 'long' : undefined),
    value: (row) => exportCellValue(col.id, row?.[col.id]),
  }))

  const workbook = createWorkbook()
  const sheetName = String(title || 'Report').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Report'
  const sheet = workbook.addWorksheet(sheetName)
  const titleRows = [title || 'Report', period ? `Period: ${period}` : '', '']
  fillExportSheet(sheet, sheetColumns, rows || [], { utc: true, titleRows })
  const titleCell = sheet.getRow(1).getCell(1)
  titleCell.font = { name: EXCEL_FONT_NAME, size: 14, bold: true }
  sheet.getRow(2).getCell(1).font = { name: EXCEL_FONT_NAME, size: 11 }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export function reportXlsxFilename(title, dateFrom, dateTo) {
  const slug = String(title || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const from = formatDisplayDate(dateFrom) || 'from'
  const to = formatDisplayDate(dateTo) || 'to'
  return `${slug}-${from}-to-${to}.xlsx`
}
