import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { buildReportXlsx, orderedReportColumns, reportXlsxFilename } from './reportXlsx.js'

const COLUMNS = [
  { id: 'wo_number', label: 'WO #' },
  { id: 'wo_status', label: 'WO status' },
  { id: 'work_done', label: 'Work done' },
  { id: 'hours', label: 'Hours' },
  { id: 'started_at', label: 'Started' },
]

const ROWS = [
  {
    wo_number: 'WO-1',
    wo_status: 'in_progress',
    work_done: 'Replaced the bearing and re-aligned the motor shaft. '.repeat(5),
    hours: '2.5',
    started_at: '2026-11-13T09:30:00Z',
  },
]

test('buildReportXlsx writes a title block and a formatted table', async () => {
  const buffer = await buildReportXlsx({
    kind: 'logs',
    columns: COLUMNS,
    rows: ROWS,
    title: 'Work Orders',
    period: '01-Nov-2026 to 30-Nov-2026',
  })
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  assert.equal(sheet.name, 'Work Orders')
  assert.equal(sheet.getRow(1).getCell(1).value, 'Work Orders')
  assert.equal(sheet.getRow(2).getCell(1).value, 'Period: 01-Nov-2026 to 30-Nov-2026')

  const header = sheet.getRow(4)
  assert.equal(header.getCell(1).value, 'WO #')
  assert.equal(header.getCell(1).font.bold, true)
  assert.equal(header.getCell(1).fill.fgColor.argb, 'FFD9D9D9')
  assert.equal(sheet.views[0].ySplit, 4)

  const data = sheet.getRow(5)
  assert.equal(data.getCell(2).value, 'In Progress')
  assert.equal(data.getCell(4).value, 2.5)
  assert.equal(data.getCell(4).alignment.horizontal, 'right')
  assert.equal(data.getCell(5).value, '13-Nov-2026 09:30')
  assert.equal(sheet.getColumn(3).width, 50)
  assert.equal(data.getCell(3).alignment.wrapText, true)
  assert.ok(data.height > 30)
  assert.ok(sheet.getColumn(2).width < 20)
})

test('buildReportXlsx resolves selected column ids for a report kind', async () => {
  const defs = orderedReportColumns('logs', ['wo_number', 'remarks'])
  assert.deepEqual(defs.map((col) => col.id), ['wo_number', 'remarks'])
  const buffer = await buildReportXlsx({ kind: 'logs', columns: ['wo_number'], rows: [{ wo_number: 'WO-9' }], title: 'T' })
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  assert.equal(workbook.worksheets[0].getRow(5).getCell(1).value, 'WO-9')
})

test('reportXlsxFilename slugifies the title and period', () => {
  assert.equal(
    reportXlsxFilename('Work Orders', '2026-11-01', '2026-11-30'),
    'work-orders-01-Nov-2026-to-30-Nov-2026.xlsx',
  )
})
