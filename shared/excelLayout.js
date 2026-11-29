/**
 * Single source of truth for exported Excel workbook formatting.
 *
 * Pure module (no ExcelJS import): every function that touches a worksheet only
 * relies on the ExcelJS worksheet API, so the same code formats workbooks built
 * on the server (`exceljs`) and in the browser (lazy `exceljs` build).
 *
 * Rules:
 *  - Short fields (dropdowns, status, dates, numbers, names): auto-fit width.
 *  - Long-text fields: fixed width, wrapped text, row height grown to fit.
 *  - Header: bold on a grey background, frozen, filterable.
 *  - Calibri 11, thin borders, top-aligned data, text left / numbers right.
 */
import { formatDisplayDateTime, formatDisplayDateValue } from './displayDate.js'
import { looksLikeHtml, plainTextFromRich } from './richText.js'

export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export const EXCEL_FONT_NAME = 'Calibri'
export const EXCEL_FONT_SIZE = 11
export const HEADER_FILL_ARGB = 'FFD9D9D9'
export const BORDER_ARGB = 'FFBFBFBF'

export const LONG_COLUMN_WIDTH = 50
export const SHORT_MIN_WIDTH = 10
export const SHORT_MAX_WIDTH = 40
export const WIDTH_PADDING = 2
/** Conservative characters per wrapped line for a LONG_COLUMN_WIDTH column. */
export const WRAP_CHARS_PER_LINE = LONG_COLUMN_WIDTH - 6
export const LINE_HEIGHT = 15
export const HEADER_ROW_HEIGHT = 22
export const MAX_ROW_HEIGHT = 409
/** Values longer than this are treated as long text even without a label hint. */
export const LONG_TEXT_THRESHOLD = 60
/** Excel hard limit for a single cell. */
export const MAX_CELL_CHARS = 32000

const LONG_LABEL_PATTERN = /\b(descriptions?|remarks?|notes?|instructions?|comments?|address|reasons?|details?|summary|errors?)\b/i

export function cellText(value, { utc = true } = {}) {
  if (value == null) return ''
  if (value instanceof Date) return formatDisplayDateTime(value, { utc })
  if (typeof value === 'object') {
    if (value.richText) return value.richText.map((part) => part.text).join('')
    if (value.text != null) return String(value.text)
    if (value.result != null) return cellText(value.result, { utc })
    if (value.hyperlink) return String(value.hyperlink)
    return ''
  }
  return String(value)
}

/**
 * Convert a raw row value into what is written to the sheet: numbers stay
 * numeric (right aligned), ISO dates become the app display format, other
 * values become text, with rich-text HTML reduced to plain text (paragraphs and
 * `<br>` become line breaks). Oversized text is clipped to Excel's cell limit.
 */
export function normalizeCellValue(value, { utc = false } = {}) {
  if (value == null || value === '') return ''
  if (typeof value === 'number') return Number.isFinite(value) ? value : ''
  const shown = formatDisplayDateValue(value, { utc })
  // Rich-text fields are stored as HTML; spreadsheets get the readable text only.
  const text = looksLikeHtml(shown) ? plainTextFromRich(shown) : String(shown)
  return text.length > MAX_CELL_CHARS ? text.slice(0, MAX_CELL_CHARS) : text
}

function textLines(text) {
  return String(text).split(/\r\n|\r|\n/)
}

function longestLine(text) {
  return textLines(text).reduce((max, line) => Math.max(max, line.length), 0)
}

/** Number of rendered lines for `text` wrapped at `charsPerLine`. */
export function wrappedLineCount(text, charsPerLine = WRAP_CHARS_PER_LINE) {
  const perLine = Math.max(1, charsPerLine)
  return textLines(text).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0)
}

export function estimateRowHeight(lineCount) {
  if (!lineCount || lineCount <= 1) return null
  return Math.min(MAX_ROW_HEIGHT, Math.max(LINE_HEIGHT, lineCount * LINE_HEIGHT))
}

/**
 * Decide whether a column holds long text. An explicit `kind` always wins.
 * Otherwise long when the header says so, or any value is long / multi-line.
 */
export function classifyColumn({ kind = null, header = '', texts = [] } = {}) {
  if (kind === 'long' || kind === 'short') return kind
  if (LONG_LABEL_PATTERN.test(String(header))) return 'long'
  for (const text of texts) {
    if (!text) continue
    if (/[\r\n]/.test(text) || text.length > LONG_TEXT_THRESHOLD) return 'long'
  }
  return 'short'
}

export function columnWidthFor({ kind, header = '', texts = [], minWidth = SHORT_MIN_WIDTH, maxWidth = SHORT_MAX_WIDTH }) {
  if (kind === 'long') return LONG_COLUMN_WIDTH
  let longest = String(header).length
  for (const text of texts) {
    const length = longestLine(text)
    if (length > longest) longest = length
  }
  return Math.min(maxWidth, Math.max(minWidth, longest + WIDTH_PADDING))
}

function resolveKind(kinds, header, colNumber) {
  if (!kinds) return null
  if (Array.isArray(kinds)) return kinds[colNumber - 1] || null
  const key = String(header || '')
  return kinds[key] || kinds[key.toLowerCase()] || kinds[colNumber] || null
}

/**
 * Layout plan for a table, independent of any spreadsheet library.
 * `headers`: header texts. `rows`: matrix of cell values (text or numbers).
 * Returns per-column `kinds`, `widths`, `numeric` (right-align) and per-row
 * `rowHeights` (`null` = default height). Used by the ExcelJS formatter and by
 * the lightweight browser writer so both produce the same sheet.
 */
export function planTable({
  headers = [],
  rows = [],
  kinds = null,
  extraTexts = {},
  minWidth = SHORT_MIN_WIDTH,
} = {}) {
  let columnCount = headers.length
  for (const row of rows) columnCount = Math.max(columnCount, row.length)

  const columnTexts = Array.from({ length: columnCount }, () => [])
  const numeric = Array.from({ length: columnCount }, () => true)
  for (const row of rows) {
    for (let c = 0; c < columnCount; c += 1) {
      const value = row[c]
      const text = cellText(value)
      if (!text) continue
      columnTexts[c].push(text)
      if (typeof value !== 'number') numeric[c] = false
    }
  }

  const resolvedKinds = []
  const widths = []
  for (let c = 0; c < columnCount; c += 1) {
    const header = cellText(headers[c])
    const kind = classifyColumn({
      kind: resolveKind(kinds, header, c + 1),
      header,
      texts: columnTexts[c],
    })
    resolvedKinds[c] = kind
    // Extra texts (dropdown lists) only widen short columns; they never make a column "long".
    const extra = extraTexts[c + 1]
    widths[c] = columnWidthFor({
      kind,
      header,
      texts: extra ? [...columnTexts[c], ...extra] : columnTexts[c],
      minWidth,
    })
    numeric[c] = numeric[c] && columnTexts[c].length > 0 && kind === 'short'
  }

  const rowHeights = rows.map((row) => {
    let lines = 1
    for (let c = 0; c < columnCount; c += 1) {
      if (resolvedKinds[c] === 'long') lines = Math.max(lines, wrappedLineCount(cellText(row[c])))
    }
    return estimateRowHeight(lines)
  })

  return { columnCount, kinds: resolvedKinds, widths, numeric, rowHeights }
}

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: BORDER_ARGB } },
  left: { style: 'thin', color: { argb: BORDER_ARGB } },
  bottom: { style: 'thin', color: { argb: BORDER_ARGB } },
  right: { style: 'thin', color: { argb: BORDER_ARGB } },
}

export function headerCellStyle(horizontal = 'left') {
  return {
    font: { name: EXCEL_FONT_NAME, size: EXCEL_FONT_SIZE, bold: true },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_ARGB } },
    alignment: { vertical: 'middle', horizontal, wrapText: true },
    border: THIN_BORDER,
  }
}

export function dataCellStyle({ horizontal = 'left', wrap = false } = {}) {
  return {
    font: { name: EXCEL_FONT_NAME, size: EXCEL_FONT_SIZE },
    alignment: { vertical: 'top', horizontal, wrapText: wrap },
    border: THIN_BORDER,
  }
}

function applyStyle(cell, style) {
  cell.font = style.font
  cell.alignment = style.alignment
  cell.border = style.border
  if (style.fill) cell.fill = style.fill
}

/**
 * Apply the standard layout to an ExcelJS worksheet that already holds its rows.
 *
 * @param sheet ExcelJS worksheet
 * @param options.headerRow   1-based header row (default 1)
 * @param options.headerRows  extra header rows (several tables in one sheet)
 * @param options.skipRows    rows left untouched (titles, notes); excluded from sizing
 * @param options.kinds       explicit `'long' | 'short'` per column: array by column
 *                            index, or object keyed by header text / column number
 * @param options.extraTexts  `{ [colNumber]: string[] }` extra values (for example a
 *                            dropdown list) that the column must be wide enough for
 * @param options.minWidth    minimum width for short columns
 * @param options.freeze      freeze rows through the header row (default true)
 * @param options.autoFilter  add a filter over header + data (default true)
 */
export function formatSheet(sheet, {
  headerRow = 1,
  headerRows = [],
  skipRows = [],
  kinds = null,
  extraTexts = {},
  minWidth = SHORT_MIN_WIDTH,
  freeze = true,
  autoFilter = true,
} = {}) {
  const headers = new Set([headerRow, ...headerRows])
  const skipped = new Set(skipRows)
  const firstHeader = Math.min(...headers)
  const lastRow = sheet.rowCount

  let lastCol = 0
  for (const rowNumber of headers) {
    lastCol = Math.max(lastCol, sheet.getRow(rowNumber).cellCount)
  }
  const dataRows = []
  for (let r = firstHeader + 1; r <= lastRow; r += 1) {
    if (headers.has(r) || skipped.has(r)) continue
    const row = sheet.getRow(r)
    if (!row.cellCount) continue
    lastCol = Math.max(lastCol, row.cellCount)
    dataRows.push(r)
  }
  if (lastCol < 1) return { columnCount: 0, kinds: [], widths: [] }

  const headerTexts = []
  for (let c = 1; c <= lastCol; c += 1) {
    headerTexts.push(cellText(sheet.getRow(firstHeader).getCell(c).value))
  }
  const matrix = dataRows.map((r) => {
    const row = sheet.getRow(r)
    return Array.from({ length: lastCol }, (_, i) => row.getCell(i + 1).value)
  })
  const plan = planTable({ headers: headerTexts, rows: matrix, kinds, extraTexts, minWidth })

  for (let c = 1; c <= lastCol; c += 1) {
    sheet.getColumn(c).width = plan.widths[c - 1]
  }

  for (const rowNumber of headers) {
    const row = sheet.getRow(rowNumber)
    row.height = HEADER_ROW_HEIGHT
    for (let c = 1; c <= lastCol; c += 1) {
      applyStyle(row.getCell(c), headerCellStyle(plan.numeric[c - 1] ? 'right' : 'left'))
    }
  }

  dataRows.forEach((r, index) => {
    const row = sheet.getRow(r)
    for (let c = 1; c <= lastCol; c += 1) {
      applyStyle(row.getCell(c), dataCellStyle({
        horizontal: plan.numeric[c - 1] ? 'right' : 'left',
        wrap: plan.kinds[c - 1] === 'long',
      }))
    }
    if (plan.rowHeights[index]) row.height = plan.rowHeights[index]
  })

  if (freeze) {
    sheet.views = [{ state: 'frozen', ySplit: firstHeader, xSplit: 0, topLeftCell: `A${firstHeader + 1}`, activeCell: `A${firstHeader + 1}` }]
  }
  if (autoFilter) {
    sheet.autoFilter = {
      from: { row: firstHeader, column: 1 },
      to: { row: Math.max(firstHeader, lastRow), column: lastCol },
    }
  }

  return { columnCount: lastCol, kinds: plan.kinds, widths: plan.widths }
}

/**
 * Turn `{ label, kind?, value?|id }` column defs and rows into `{ headers, matrix, kinds }`.
 * `value` may be a function. Cell values are normalized (dates, rich text, numbers).
 */
export function buildExportTable(columns, rows, { utc = false } = {}) {
  return {
    headers: columns.map((col) => String(col.label ?? '')),
    matrix: (rows || []).map((row) => columns.map((col) => {
      const raw = typeof col.value === 'function' ? col.value(row) : row?.[col.id]
      return normalizeCellValue(raw, { utc })
    })),
    kinds: columns.map((col) => col.kind || null),
  }
}

/** Build an ExcelJS worksheet from column defs and rows, then format it. */
export function fillExportSheet(sheet, columns, rows, {
  utc = false,
  titleRows = [],
  formatOptions = {},
} = {}) {
  let cursor = 1
  for (const title of titleRows) {
    sheet.getRow(cursor).getCell(1).value = title
    cursor += 1
  }
  const skipRows = titleRows.length ? Array.from({ length: titleRows.length }, (_, i) => i + 1) : []
  const headerRow = cursor
  const table = buildExportTable(columns, rows, { utc })
  sheet.getRow(headerRow).values = table.headers
  for (const values of table.matrix) {
    cursor += 1
    sheet.getRow(cursor).values = values
  }
  return formatSheet(sheet, {
    headerRow,
    skipRows,
    kinds: table.kinds,
    ...formatOptions,
  })
}
