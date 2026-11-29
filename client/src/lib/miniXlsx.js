/**
 * Minimal single-sheet .xlsx writer for browser exports (about 10 KB with fflate,
 * instead of shipping the full ExcelJS library).
 *
 * It renders the layout computed by `planTable` in shared/excelLayout.js, so the
 * result matches server-built workbooks: bold grey frozen header with a filter,
 * auto-fit short columns, wrapped fixed-width long columns, Calibri 11, borders.
 */
import { zipSync, strToU8 } from 'fflate'
import {
  BORDER_ARGB,
  EXCEL_FONT_NAME,
  EXCEL_FONT_SIZE,
  HEADER_FILL_ARGB,
  HEADER_ROW_HEIGHT,
} from '../../../shared/excelLayout.js'

const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

// Cell format ids (see STYLES_XML cellXfs).
const STYLE_HEADER_LEFT = 1
const STYLE_HEADER_RIGHT = 2
const STYLE_DATA_LEFT = 3
const STYLE_DATA_WRAP = 4
const STYLE_DATA_RIGHT = 5

// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

function escapeXml(value) {
  return String(value)
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 0-based column index -> Excel letters (0 -> A, 26 -> AA). */
export function columnLetters(index) {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

const border = `<border><left style="thin"><color rgb="${BORDER_ARGB}"/></left><right style="thin"><color rgb="${BORDER_ARGB}"/></right><top style="thin"><color rgb="${BORDER_ARGB}"/></top><bottom style="thin"><color rgb="${BORDER_ARGB}"/></bottom><diagonal/></border>`

const STYLES_XML = `${XML_HEADER}<styleSheet xmlns="${NS_MAIN}">`
  + `<fonts count="2">`
  + `<font><sz val="${EXCEL_FONT_SIZE}"/><name val="${EXCEL_FONT_NAME}"/></font>`
  + `<font><b/><sz val="${EXCEL_FONT_SIZE}"/><name val="${EXCEL_FONT_NAME}"/></font>`
  + `</fonts>`
  + `<fills count="3">`
  + `<fill><patternFill patternType="none"/></fill>`
  + `<fill><patternFill patternType="gray125"/></fill>`
  + `<fill><patternFill patternType="solid"><fgColor rgb="${HEADER_FILL_ARGB}"/><bgColor indexed="64"/></patternFill></fill>`
  + `</fills>`
  + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${border}</borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="6">`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
  + `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>`
  + `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>`
  + `</cellXfs>`
  + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`
  + `</styleSheet>`

function cellXml(ref, value, style) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
  }
  const text = value == null ? '' : String(value)
  if (!text) return `<c r="${ref}" s="${style}"/>`
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`
}

function sheetXml({ headers, rows, plan }) {
  const lastCol = Math.max(plan.columnCount, 1)
  const lastRow = rows.length + 1
  const cols = plan.widths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join('')

  const headerCells = Array.from({ length: lastCol }, (_, c) => cellXml(
    `${columnLetters(c)}1`,
    headers[c] ?? '',
    plan.numeric[c] ? STYLE_HEADER_RIGHT : STYLE_HEADER_LEFT,
  )).join('')
  let sheetData = `<row r="1" ht="${HEADER_ROW_HEIGHT}" customHeight="1">${headerCells}</row>`

  rows.forEach((row, index) => {
    const rowNumber = index + 2
    const height = plan.rowHeights[index]
    const cells = Array.from({ length: lastCol }, (_, c) => {
      let style = STYLE_DATA_LEFT
      if (plan.numeric[c]) style = STYLE_DATA_RIGHT
      else if (plan.kinds[c] === 'long') style = STYLE_DATA_WRAP
      return cellXml(`${columnLetters(c)}${rowNumber}`, row[c], style)
    }).join('')
    const attrs = height ? ` ht="${height}" customHeight="1"` : ''
    sheetData += `<row r="${rowNumber}"${attrs}>${cells}</row>`
  })

  return `${XML_HEADER}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
    + `<sheetFormatPr defaultRowHeight="15"/>`
    + `<cols>${cols}</cols>`
    + `<sheetData>${sheetData}</sheetData>`
    + `<autoFilter ref="A1:${columnLetters(lastCol - 1)}${lastRow}"/>`
    + `</worksheet>`
}

function safeSheetName(name) {
  const cleaned = String(name || 'Export').replace(/[\\/?*[\]:]/g, ' ').trim()
  return (cleaned || 'Export').slice(0, 31)
}

/**
 * @param {{ sheetName?: string, headers: string[], rows: Array<Array<string|number>>,
 *           plan: ReturnType<typeof import('../../../shared/excelLayout.js').planTable> }} table
 * @returns {Uint8Array} .xlsx file bytes
 */
export function buildXlsxBytes({ sheetName, headers, rows, plan }) {
  const files = {
    '[Content_Types].xml': strToU8(`${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
      + `</Types>`),
    '_rels/.rels': strToU8(`${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/>`
      + `</Relationships>`),
    'xl/workbook.xml': strToU8(`${XML_HEADER}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">`
      + `<sheets><sheet name="${escapeXml(safeSheetName(sheetName))}" sheetId="1" r:id="rId1"/></sheets>`
      + `</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="${NS_REL}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `<Relationship Id="rId2" Type="${NS_REL}/styles" Target="styles.xml"/>`
      + `</Relationships>`),
    'xl/styles.xml': strToU8(STYLES_XML),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml({ headers, rows, plan })),
  }
  return zipSync(files, { level: 6 })
}
