import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildReadyReportName,
  readyReportContentType,
  readyReportStoragePaths,
} from './reportReadyService.js'

describe('buildReadyReportName', () => {
  it('combines title and period', () => {
    assert.equal(
      buildReadyReportName({ title: 'Work Orders', period: '01-Jan-2026 to 07-Jan-2026' }),
      'Work Orders (01-Jan-2026 to 07-Jan-2026)',
    )
  })

  it('falls back to Report when empty', () => {
    assert.equal(buildReadyReportName({}), 'Report')
  })

  it('prefers custom name', () => {
    assert.equal(
      buildReadyReportName({ customName: 'Plant A weekly', title: 'Work Orders', period: 'Week' }),
      'Plant A weekly (Week)',
    )
  })
})

describe('readyReportStoragePaths', () => {
  it('nests files under org/ready/id', () => {
    const paths = readyReportStoragePaths(
      'org-1',
      'ready-1',
      'Work Orders.pdf',
      'Work Orders.xlsx',
    )
    assert.equal(paths.pdfPath, 'org-1/ready/ready-1/Work_Orders.pdf')
    assert.equal(paths.xlsxPath, 'org-1/ready/ready-1/Work_Orders.xlsx')
  })

  it('adds .xlsx when missing and keeps legacy .csv names', () => {
    assert.equal(
      readyReportStoragePaths('org-1', 'r', 'a.pdf', 'Report').xlsxPath,
      'org-1/ready/r/Report.xlsx',
    )
    assert.equal(
      readyReportStoragePaths('org-1', 'r', 'a.pdf', 'old.csv').xlsxPath,
      'org-1/ready/r/old.csv',
    )
  })
})

describe('readyReportContentType', () => {
  it('serves xlsx by default and csv for legacy rows', () => {
    assert.match(readyReportContentType('a.xlsx'), /spreadsheetml\.sheet/)
    assert.equal(readyReportContentType('a.csv'), 'text/csv; charset=utf-8')
  })
})
