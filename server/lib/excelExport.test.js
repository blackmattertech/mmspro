import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { buildExportWorkbook, sendExcel, xlsxFilename } from './excelExport.js'
import { formatSheet } from '../shared/excelLayout.js'

async function load(buffer) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  return workbook
}

const LONG_TEXT = 'This is a long problem description that should wrap inside a fixed width column. '.repeat(4)

const COLUMNS = [
  { label: 'WO #', value: (row) => row.no },
  { label: 'Status', value: (row) => row.status },
  { label: 'Problem description', value: (row) => row.text },
  { label: 'Progress %', value: (row) => row.progress },
  { label: 'Created', value: (row) => row.created },
]

const ROWS = [
  { no: 'WO-0001', status: 'In progress', text: LONG_TEXT, progress: 40, created: '2026-11-13T10:00:00Z' },
  { no: 'WO-0002', status: 'Open', text: 'Short', progress: 5, created: '2026-11-14' },
]

test('buildExportWorkbook formats header: bold, grey fill, frozen, filter', async () => {
  const sheet = (await load(await buildExportWorkbook({ sheetName: 'Work orders', columns: COLUMNS, rows: ROWS }))).worksheets[0]
  assert.equal(sheet.name, 'Work orders')
  for (let c = 1; c <= COLUMNS.length; c += 1) {
    const cell = sheet.getRow(1).getCell(c)
    assert.equal(cell.font.bold, true)
    assert.equal(cell.fill.fgColor.argb, 'FFD9D9D9')
  }
  assert.equal(sheet.views[0].state, 'frozen')
  assert.equal(sheet.views[0].ySplit, 1)
  assert.ok(sheet.autoFilter)
})

test('short columns auto-fit while long columns are fixed width and wrapped', async () => {
  const sheet = (await load(await buildExportWorkbook({ columns: COLUMNS, rows: ROWS }))).worksheets[0]
  const status = sheet.getColumn(2).width
  const description = sheet.getColumn(3).width
  assert.ok(status >= 10 && status <= 20, `status width ${status}`)
  assert.equal(description, 50)
  assert.equal(sheet.getRow(2).getCell(3).alignment.wrapText, true)
  assert.ok(!sheet.getRow(2).getCell(2).alignment.wrapText)
})

test('rows with long text get a taller row; short rows keep the default height', async () => {
  const sheet = (await load(await buildExportWorkbook({ columns: COLUMNS, rows: ROWS }))).worksheets[0]
  assert.ok(sheet.getRow(2).height > 30, `row height ${sheet.getRow(2).height}`)
  assert.ok(!sheet.getRow(3).height || sheet.getRow(3).height <= 15)
})

test('alignment, font and number handling are consistent', async () => {
  const sheet = (await load(await buildExportWorkbook({ columns: COLUMNS, rows: ROWS }))).worksheets[0]
  for (let r = 2; r <= 3; r += 1) {
    for (let c = 1; c <= COLUMNS.length; c += 1) {
      const cell = sheet.getRow(r).getCell(c)
      assert.equal(cell.font.name, 'Calibri')
      assert.equal(cell.font.size, 11)
      assert.equal(cell.alignment.vertical, 'top')
    }
  }
  assert.equal(sheet.getRow(2).getCell(4).value, 40)
  assert.equal(sheet.getRow(2).getCell(4).alignment.horizontal, 'right')
  assert.equal(sheet.getRow(2).getCell(1).alignment.horizontal, 'left')
  assert.equal(sheet.getRow(2).getCell(5).value, '13-Nov-2026 10:00')
  assert.equal(sheet.getRow(3).getCell(5).value, '14-Nov-2026')
})

test('explicit column kind overrides inference', async () => {
  const columns = [
    { label: 'Notes', kind: 'short', value: (row) => row.text },
    { label: 'Code', kind: 'long', value: (row) => row.no },
  ]
  const sheet = (await load(await buildExportWorkbook({ columns, rows: ROWS }))).worksheets[0]
  assert.equal(sheet.getColumn(1).width, 40)
  assert.equal(sheet.getColumn(2).width, 50)
})

test('empty export still writes a formatted header row', async () => {
  const sheet = (await load(await buildExportWorkbook({ columns: COLUMNS, rows: [] }))).worksheets[0]
  assert.equal(sheet.getRow(1).getCell(1).value, 'WO #')
  assert.equal(sheet.getRow(1).getCell(1).font.bold, true)
})

test('formatSheet skips title rows and sizes from data only', async () => {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('S')
  sheet.addRow(['A very long report title that must not widen the first column'])
  sheet.addRow([])
  sheet.addRow(['Name', 'Qty'])
  sheet.addRow(['Pump', 3])
  formatSheet(sheet, { headerRow: 3, skipRows: [1, 2] })
  assert.ok(sheet.getColumn(1).width < 20)
  assert.equal(sheet.getRow(3).getCell(1).font.bold, true)
  assert.equal(sheet.views[0].ySplit, 3)
})

test('sendExcel sets xlsx headers and a .xlsx filename', async () => {
  const headers = {}
  let body = null
  const res = {
    setHeader: (key, value) => { headers[key] = value },
    send: (value) => { body = value },
  }
  await sendExcel(res, 'locations.csv', ROWS, COLUMNS)
  assert.match(headers['Content-Type'], /spreadsheetml\.sheet/)
  assert.equal(headers['Content-Disposition'], 'attachment; filename="locations.xlsx"')
  assert.ok(Buffer.isBuffer(body) && body.length > 0)
  assert.equal(body[0], 0x50)
})

test('xlsxFilename normalizes extensions', () => {
  assert.equal(xlsxFilename('plans.csv'), 'plans.xlsx')
  assert.equal(xlsxFilename('plans.xlsx'), 'plans.xlsx')
  assert.equal(xlsxFilename('plans'), 'plans.xlsx')
  assert.equal(xlsxFilename(''), 'export.xlsx')
})

test('rich-text HTML is exported as plain wrapped text, not tags', async () => {
  const columns = [{ label: 'Problem description', value: (row) => row.html }]
  const rows = [{ html: '<p>BRANDS LIST. CREATORS SCALE.<br>The only ecosystem where you get paid for actual sales, not fake impressions.</p>' }]
  const sheet = (await load(await buildExportWorkbook({ columns, rows }))).worksheets[0]
  const cell = sheet.getRow(2).getCell(1)
  assert.ok(!/[<>]/.test(cell.value), cell.value)
  assert.match(cell.value, /^BRANDS LIST\. CREATORS SCALE\.\nThe only ecosystem/)
  assert.equal(cell.alignment.wrapText, true)
  assert.ok(sheet.getRow(2).height >= 30)
})
