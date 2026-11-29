import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { buildReliabilityWorkbookBuffer } from './reliabilityService.js'

const REPORT = {
  filters: { date_from: '2026-11-01', date_to: '2026-11-30' },
  evaluationHours: 100,
  terminology: 'MTBF = mean time between failures.',
  plantSummary: { equipmentIncluded: 2, breakdownEvents: 3, mtbf: 12.5 },
  equipmentRows: [
    { equipmentCode: 'PMP-01', equipmentName: 'Feed pump', plantName: 'Plant A', departmentName: 'Utilities', failures: 3, runningHours: 120 },
  ],
  calculationExamples: {
    equipmentLabel: 'PMP-01',
    equipmentExample: [{ metric: 'MTBF', formula: 'Running hours / failures', substitution: '120 / 3', result: '40' }],
    plantExample: [{ metric: 'Plant MTBF', formula: 'Sum of running hours / sum of failures', substitution: '240 / 6', result: '40' }],
  },
}

test('reliability workbook uses the shared grey bold header on every table', async () => {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await buildReliabilityWorkbookBuffer(REPORT))
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['Plant Summary', 'Equipment Details', 'Calculations'])

  for (const name of ['Plant Summary', 'Equipment Details']) {
    const header = workbook.getWorksheet(name).getRow(4).getCell(1)
    assert.equal(header.font.bold, true, name)
    assert.equal(header.fill.fgColor.argb, 'FFD9D9D9', name)
  }

  const calc = workbook.getWorksheet('Calculations')
  const headerRows = []
  calc.eachRow((row, rowNumber) => {
    if (row.getCell(1).value === 'Metric') headerRows.push(rowNumber)
  })
  assert.equal(headerRows.length, 2)
  for (const rowNumber of headerRows) {
    assert.equal(calc.getRow(rowNumber).getCell(2).fill.fgColor.argb, 'FFD9D9D9')
  }
  assert.equal(calc.getColumn(2).width, 50)
  assert.equal(calc.getRow(headerRows[0] + 1).getCell(2).alignment.wrapText, true)
})
