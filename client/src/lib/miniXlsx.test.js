import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { buildClientExcelBytes } from './clientExcelBytes.js'
import { columnLetters } from './miniXlsx.js'

const LONG = 'Replace the worn belt on conveyor 4 and re-tension it. '.repeat(4)

const COLUMNS = [
  { label: 'WO #', value: (row) => row.no },
  { label: 'Status', value: (row) => row.status },
  { label: 'Problem description', value: (row) => row.html },
  { label: 'Progress %', value: (row) => row.progress },
  { label: 'Created', value: (row) => row.created },
]
const ROWS = [
  { no: 'WO-1', status: 'In progress', html: `<p>${LONG}</p>`, progress: 40, created: '2026-11-13T10:00:00' },
  { no: 'WO-2', status: 'Open', html: '<p>Seal leak</p>', progress: 5, created: '2026-11-14' },
]

async function load(bytes) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(Buffer.from(bytes))
  return workbook.worksheets[0]
}

test('columnLetters maps indexes to Excel letters', () => {
  assert.equal(columnLetters(0), 'A')
  assert.equal(columnLetters(25), 'Z')
  assert.equal(columnLetters(26), 'AA')
})

test('browser writer produces a valid workbook with the standard header', async () => {
  const sheet = await load(buildClientExcelBytes('work-orders.xlsx', ROWS, COLUMNS))
  assert.equal(sheet.name, 'work-orders')
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((c) => sheet.getRow(1).getCell(c).value),
    ['WO #', 'Status', 'Problem description', 'Progress %', 'Created'],
  )
  for (let c = 1; c <= 5; c += 1) {
    const cell = sheet.getRow(1).getCell(c)
    assert.equal(cell.font.bold, true)
    assert.equal(cell.fill.fgColor.argb, 'FFD9D9D9')
    assert.equal(cell.font.name, 'Calibri')
  }
  assert.equal(sheet.views[0].state, 'frozen')
  assert.equal(sheet.views[0].ySplit, 1)
  assert.ok(sheet.autoFilter)
})

test('browser writer sizes short columns, wraps long ones and grows rows', async () => {
  const sheet = await load(buildClientExcelBytes('x', ROWS, COLUMNS))
  assert.equal(sheet.getColumn(3).width, 50)
  assert.ok(sheet.getColumn(2).width >= 10 && sheet.getColumn(2).width <= 20)
  assert.equal(sheet.getRow(2).getCell(3).alignment.wrapText, true)
  assert.ok(sheet.getRow(2).height > 30)
  assert.ok(!sheet.getRow(3).height || sheet.getRow(3).height <= 15)
})

test('browser writer keeps numbers numeric and strips rich-text tags and dates', async () => {
  const sheet = await load(buildClientExcelBytes('x', ROWS, COLUMNS))
  assert.equal(sheet.getRow(2).getCell(4).value, 40)
  assert.equal(sheet.getRow(2).getCell(4).alignment.horizontal, 'right')
  assert.equal(sheet.getRow(2).getCell(1).alignment.horizontal, 'left')
  assert.ok(!/[<>]/.test(sheet.getRow(2).getCell(3).value))
  assert.equal(sheet.getRow(3).getCell(3).value, 'Seal leak')
  assert.equal(sheet.getRow(2).getCell(5).value, '13-Nov-2026 10:00')
  assert.equal(sheet.getRow(3).getCell(5).value, '14-Nov-2026')
})

test('browser writer escapes XML and handles empty exports', async () => {
  const tricky = await load(buildClientExcelBytes('x', [{ a: 'A & B "q" <3\u0001' }], [{ label: 'Name & <Co>', id: 'a' }]))
  assert.equal(tricky.getRow(1).getCell(1).value, 'Name & <Co>')
  assert.equal(tricky.getRow(2).getCell(1).value, 'A & B "q" <3')

  const empty = await load(buildClientExcelBytes('x', [], COLUMNS))
  assert.equal(empty.getRow(1).getCell(1).value, 'WO #')
  assert.equal(empty.getRow(1).getCell(1).font.bold, true)
})
