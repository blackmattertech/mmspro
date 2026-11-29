import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { parseToIsoDate } from './displayDate.js'
import { formatSheet } from '../shared/excelLayout.js'

export const TEMPLATE_SHEET = 'Template'
export const VALID_VALUES_SHEET = 'Valid values'
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const DEFAULT_DROPDOWN_ROWS = 1000

/** Excel often writes these without the cp: prefix; ExcelJS CoreXform rejects that. */
const UNPREFIXED_CORE_PROPS = [
  'lastModifiedBy',
  'keywords',
  'category',
  'contentStatus',
  'revision',
  'version',
]

function looksLikeZip(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
}

/**
 * Normalize docProps/core.xml so ExcelJS can load workbooks re-saved by Excel / Sheets / Numbers.
 * Import paths only need sheet data — drop core props if still unreadable.
 */
export async function sanitizeXlsxBuffer(buffer) {
  if (!looksLikeZip(buffer)) return buffer

  const zip = await JSZip.loadAsync(buffer)
  const coreEntry = zip.file('docProps/core.xml')
  if (!coreEntry) return buffer

  let core = await coreEntry.async('string')
  const original = core
  for (const name of UNPREFIXED_CORE_PROPS) {
    core = core.replace(new RegExp(`</?${name}\\b`, 'g'), (match) => match.replace(name, `cp:${name}`))
  }
  core = core.replace(/cp:cp:/g, 'cp:')
  if (core === original) return buffer

  zip.file('docProps/core.xml', core)
  return Buffer.from(await zip.generateAsync({ type: 'uint8array' }))
}

async function stripCoreProps(buffer) {
  if (!looksLikeZip(buffer)) return buffer
  const zip = await JSZip.loadAsync(buffer)
  if (!zip.file('docProps/core.xml')) return buffer
  zip.remove('docProps/core.xml')
  return Buffer.from(await zip.generateAsync({ type: 'uint8array' }))
}

function isCorePropsParseError(err) {
  const message = String(err?.message || '')
  return /Unexpected xml node in parseOpen/i.test(message)
    || /lastModifiedBy/i.test(message)
    || /coreProperties/i.test(message)
}

/** Load an .xlsx buffer, tolerating Excel-saved core.xml that stock ExcelJS rejects. */
export async function loadExcelWorkbook(buffer) {
  const workbook = new ExcelJS.Workbook()
  const sanitized = await sanitizeXlsxBuffer(buffer)
  try {
    await workbook.xlsx.load(sanitized)
    return workbook
  } catch (err) {
    if (!isCorePropsParseError(err)) throw err
    const stripped = await stripCoreProps(sanitized)
    await workbook.xlsx.load(stripped)
    return workbook
  }
}

export function normalizeName(value) {
  return String(value ?? '').trim().toLowerCase()
}

/** 1-based column index → Excel column letters (1 → A, 27 → AA). */
export function excelColumnLetter(index) {
  let n = Number(index)
  if (!Number.isFinite(n) || n < 1) return 'A'
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function quoteSheetName(name) {
  return `'${String(name).replace(/'/g, "''")}'`
}

/** Template column numbers (1-based) a Valid values column applies to. */
function dropdownTargetColumns(templateColumns, column) {
  const templateColByHeader = new Map(
    templateColumns.map((header, index) => [normalizeName(header), index + 1]),
  )
  const targets = (column.appliesTo?.length ? column.appliesTo : [column.header])
    .map((header) => String(header || '').trim())
    .filter(Boolean)
  return targets
    .map((target) => ({ target, colNumber: templateColByHeader.get(normalizeName(target)) }))
    .filter((item) => item.colNumber)
}

/**
 * Attach Excel list validations on Template columns that have matching Valid values.
 * Safe to call from shared and custom workbook builders.
 */
export function applyTemplateDropdowns(templateSheet, templateColumns, validColumns, { dataRows = DEFAULT_DROPDOWN_ROWS } = {}) {
  if (!templateSheet || !templateColumns?.length || !validColumns?.length) return

  const endRow = Math.max(2, Number(dataRows) || DEFAULT_DROPDOWN_ROWS)

  validColumns.forEach((column, validIndex) => {
    const values = (column.values || [])
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
    if (!values.length) return

    const validColLetter = excelColumnLetter(validIndex + 1)
    const formula = `${quoteSheetName(VALID_VALUES_SHEET)}!$${validColLetter}$2:$${validColLetter}$${values.length + 1}`

    for (const { target, colNumber } of dropdownTargetColumns(templateColumns, column)) {
      const templateColLetter = excelColumnLetter(colNumber)
      templateSheet.dataValidations.add(`${templateColLetter}2:${templateColLetter}${endRow}`, {
        type: 'list',
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: true,
        showInputMessage: true,
        promptTitle: target,
        prompt: 'Select a value from the list',
        errorTitle: 'Invalid value',
        error: `Please select a valid ${target} from the dropdown.`,
        errorStyle: 'warning',
      })
    }
  })
}

/**
 * Apply the standard export layout to a template workbook: bold grey frozen header,
 * dropdown columns sized to their longest list value, long text wrapped.
 * Used by `buildWorkbook` and by the module-specific template builders.
 */
export function formatTemplateSheets({
  templateSheet,
  templateColumns = [],
  validSheet = null,
  validColumns = [],
  kinds = null,
  minWidth = 16,
} = {}) {
  const extraTexts = {}
  for (const column of validColumns) {
    const values = (column.values || []).map((value) => String(value ?? '').trim()).filter(Boolean)
    if (!values.length) continue
    for (const { colNumber } of dropdownTargetColumns(templateColumns, column)) {
      extraTexts[colNumber] = (extraTexts[colNumber] || []).concat(values)
    }
  }
  if (templateSheet) formatSheet(templateSheet, { kinds, extraTexts, minWidth, autoFilter: false })
  if (validSheet) formatSheet(validSheet, { minWidth: 18, autoFilter: false })
}

export function cellToString(value) {
  if (value == null) return ''
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof value === 'object') {
    if (value.text) return String(value.text)
    if (value.result != null) return cellToString(value.result)
    if (value.richText) return value.richText.map((part) => part.text).join('')
    return ''
  }
  return String(value).trim()
}

export function cellToDate(value) {
  const text = cellToString(value)
  if (!text) return null
  return parseToIsoDate(text)
}

export function parseList(value) {
  return String(value || '')
    .split(/[,;|]/)
    .map((part) => part.trim())
    .filter(Boolean)
}

export function matchChoice(value, options) {
  const raw = String(value || '').trim()
  if (!raw) return null
  const needle = normalizeName(raw)
  const match = options.find((option) => (
    normalizeName(option.value) === needle || normalizeName(option.label) === needle
  ))
  return match?.value || null
}

export function findByNameOrCode(rows, value, fields = ['name', 'code']) {
  const token = normalizeName(String(value || '').split(/\s*[—–−-]\s*/)[0])
  if (!token || !rows?.length) return null
  return rows.find((row) => fields.some((field) => normalizeName(row?.[field]) === token))
    || rows.find((row) => fields.some((field) => {
      const haystack = normalizeName(row?.[field])
      return haystack && (haystack.includes(token) || token.includes(haystack))
    }))
    || null
}

export async function buildWorkbook(templateColumns, validColumns = [], {
  sampleRow = null,
  sampleRows = null,
  dataRows = DEFAULT_DROPDOWN_ROWS,
} = {}) {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'MMS Pro'
  workbook.created = new Date()

  const templateSheet = workbook.addWorksheet(TEMPLATE_SHEET)
  templateSheet.addRow(templateColumns)
  const samples = sampleRows || (sampleRow ? [sampleRow] : [])
  for (const sample of samples) {
    templateSheet.addRow(templateColumns.map((header) => sample[header] ?? ''))
  }

  const validSheet = workbook.addWorksheet(VALID_VALUES_SHEET)
  const columns = validColumns.length
    ? validColumns
    : [{ header: 'Instructions', values: ['Fill the Template sheet using these valid values.'] }]
  validSheet.addRow(columns.map((col) => col.header))
  const maxRows = Math.max(0, ...columns.map((col) => (col.values || []).length))
  for (let i = 0; i < maxRows; i += 1) {
    validSheet.addRow(columns.map((col) => col.values?.[i] ?? ''))
  }

  applyTemplateDropdowns(templateSheet, templateColumns, columns, { dataRows })
  formatTemplateSheets({ templateSheet, templateColumns, validSheet, validColumns: columns })

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}

export function readTemplateRows(workbook, expectedColumns, { extraColumns = [], aliases = {} } = {}) {
  const sheet = workbook.getWorksheet(TEMPLATE_SHEET) || workbook.worksheets[0]
  if (!sheet) {
    throw Object.assign(new Error('No worksheet found in file'), { status: 400 })
  }

  const headerRow = sheet.getRow(1)
  const columnByHeader = new Map()
  headerRow.eachCell((cell, colNumber) => {
    const header = cellToString(cell.value)
    if (header) columnByHeader.set(normalizeName(header), colNumber)
  })

  for (const col of expectedColumns) {
    if (columnByHeader.has(normalizeName(col))) continue
    const alias = (aliases[col] || []).find((name) => columnByHeader.has(normalizeName(name)))
    if (alias) {
      columnByHeader.set(normalizeName(col), columnByHeader.get(normalizeName(alias)))
      continue
    }
    throw Object.assign(
      new Error(`Missing column "${col}" in template. Download the latest sample file and try again.`),
      { status: 400 },
    )
  }

  const columnsToRead = [...expectedColumns]
  for (const col of extraColumns) {
    if (!columnByHeader.has(normalizeName(col))) continue
    if (columnsToRead.some((existing) => normalizeName(existing) === normalizeName(col))) continue
    columnsToRead.push(col)
  }

  const rows = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    const rowValues = {}
    for (const col of columnsToRead) {
      const colNumber = columnByHeader.get(normalizeName(col))
      if (!colNumber) continue
      rowValues[col] = cellToString(row.getCell(colNumber).value)
    }
    if (!columnsToRead.some((col) => rowValues[col])) continue
    rows.push({ rowNumber, rowValues })
  }
  return rows
}

export async function countExcelDataRows(buffer) {
  const workbook = await loadExcelWorkbook(buffer)
  const sheet = workbook.getWorksheet(TEMPLATE_SHEET) || workbook.worksheets[0]
  if (!sheet) return 0
  let count = 0
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= 1) return
    let hasValue = false
    row.eachCell({ includeEmpty: false }, () => {
      hasValue = true
    })
    if (hasValue) count += 1
  })
  return count
}

export async function runBulkImport(buffer, columns, importRow, options = {}) {
  const workbook = await loadExcelWorkbook(buffer)
  const rows = readTemplateRows(workbook, columns, options)
  const results = { created: 0, failed: 0, errors: [], preview: [] }
  const chunkSize = Math.max(1, Number(options.chunkSize) || 20)
  const { emitImportProgress } = await import('./importProgressContext.js')
  emitImportProgress(0, rows.length)

  for (let index = 0; index < rows.length; index += chunkSize) {
    const chunk = rows.slice(index, index + chunkSize)
    const outcomes = await Promise.allSettled(
      chunk.map(({ rowNumber, rowValues }) => importRow(rowValues, rowNumber)),
    )
    outcomes.forEach((outcome, offset) => {
      const rowNumber = chunk[offset].rowNumber
      if (outcome.status === 'fulfilled') {
        results.created += 1
        if (outcome.value && results.preview.length < 250) {
          results.preview.push({ row: rowNumber, ...outcome.value })
        }
      } else {
        results.failed += 1
        results.errors.push({
          row: rowNumber,
          message: outcome.reason?.message || 'Import failed',
        })
      }
    })
    emitImportProgress(Math.min(rows.length, index + chunk.length), rows.length)
  }

  return results
}

export function bufferFromBase64Upload(raw) {
  if (!raw || typeof raw !== 'string') {
    const err = new Error('File data is required')
    err.status = 400
    throw err
  }
  const base64 = raw.includes(',') ? raw.split(',').pop() : raw
  const buffer = Buffer.from(base64, 'base64')
  if (!buffer.length) {
    const err = new Error('File data is invalid')
    err.status = 400
    throw err
  }
  return buffer
}

export function excelFilePayload(filename, buffer) {
  return {
    filename,
    contentType: XLSX_TYPE,
    data: buffer.toString('base64'),
  }
}
