import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { buildWorkbook, TEMPLATE_SHEET } from './excelTemplate.js'
import { IMPORT_ERROR_COLUMN, buildFailedRowsWorkbook } from './importErrorWorkbook.js'

test('failed-rows workbook keeps only failed rows with a wrapped Import errors column', async () => {
  const source = await buildWorkbook(['Name', 'Code'], [], {
    sampleRows: [
      { Name: 'Good', Code: 'A' },
      { Name: 'Bad', Code: 'B' },
    ],
  })
  const failed = await buildFailedRowsWorkbook(source, [
    { row: 3, message: 'Code B is already used by another record in this organization.' },
  ])
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(failed)
  const sheet = workbook.getWorksheet(TEMPLATE_SHEET)

  assert.equal(sheet.rowCount, 2)
  assert.equal(sheet.getRow(1).getCell(3).value, IMPORT_ERROR_COLUMN)
  assert.equal(sheet.getRow(1).getCell(1).font.bold, true)
  assert.equal(sheet.getRow(1).getCell(1).fill.fgColor.argb, 'FFD9D9D9')
  assert.equal(sheet.getRow(2).getCell(1).value, 'Bad')
  assert.equal(sheet.getColumn(3).width, 50)
  assert.equal(sheet.getRow(2).getCell(3).alignment.wrapText, true)
})
