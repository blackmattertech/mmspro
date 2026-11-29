import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LONG_COLUMN_WIDTH,
  MAX_ROW_HEIGHT,
  SHORT_MAX_WIDTH,
  SHORT_MIN_WIDTH,
  classifyColumn,
  columnWidthFor,
  estimateRowHeight,
  normalizeCellValue,
  wrappedLineCount,
} from './excelLayout.js'

test('classifyColumn honours an explicit kind', () => {
  assert.equal(classifyColumn({ kind: 'short', header: 'Description', texts: ['x'.repeat(200)] }), 'short')
  assert.equal(classifyColumn({ kind: 'long', header: 'Status', texts: ['Open'] }), 'long')
})

test('classifyColumn infers long text from header, length or newlines', () => {
  assert.equal(classifyColumn({ header: 'Problem description', texts: ['short'] }), 'long')
  assert.equal(classifyColumn({ header: 'Remarks' }), 'long')
  assert.equal(classifyColumn({ header: 'Title', texts: ['x'.repeat(61)] }), 'long')
  assert.equal(classifyColumn({ header: 'Title', texts: ['line one\nline two'] }), 'long')
  assert.equal(classifyColumn({ header: 'Status', texts: ['Open', 'Closed'] }), 'short')
})

test('columnWidthFor fits short content within min and max bounds', () => {
  assert.equal(columnWidthFor({ kind: 'short', header: 'ID', texts: ['1'] }), SHORT_MIN_WIDTH)
  const mid = columnWidthFor({ kind: 'short', header: 'Status', texts: ['In progress'] })
  assert.ok(mid > SHORT_MIN_WIDTH && mid < SHORT_MAX_WIDTH)
  assert.equal(columnWidthFor({ kind: 'short', header: 'H', texts: ['x'.repeat(200)] }), SHORT_MAX_WIDTH)
  assert.equal(columnWidthFor({ kind: 'long', header: 'H', texts: ['x'.repeat(500)] }), LONG_COLUMN_WIDTH)
})

test('wrappedLineCount and estimateRowHeight grow with content', () => {
  assert.equal(wrappedLineCount('short', 40), 1)
  assert.equal(wrappedLineCount('x'.repeat(100), 40), 3)
  assert.equal(wrappedLineCount('a\nb\n\nc', 40), 4)
  assert.equal(estimateRowHeight(1), null)
  assert.equal(estimateRowHeight(3), 45)
  assert.equal(estimateRowHeight(10_000), MAX_ROW_HEIGHT)
})

test('normalizeCellValue keeps numbers, formats ISO dates and clips huge text', () => {
  assert.equal(normalizeCellValue(null), '')
  assert.equal(normalizeCellValue(42), 42)
  assert.equal(normalizeCellValue(Number.NaN), '')
  assert.equal(normalizeCellValue('2026-11-13'), '13-Nov-2026')
  assert.equal(normalizeCellValue('plain'), 'plain')
  assert.equal(normalizeCellValue('x'.repeat(40_000)).length, 32_000)
})

test('normalizeCellValue turns rich-text HTML into plain text with line breaks', () => {
  assert.equal(normalizeCellValue('<p>Seal leak observed in unloading pump</p>'), 'Seal leak observed in unloading pump')
  assert.equal(
    normalizeCellValue('<p>BRANDS LIST.<br>The only ecosystem.</p><p>Second &amp; last</p>'),
    'BRANDS LIST.\nThe only ecosystem.\nSecond & last',
  )
  assert.equal(normalizeCellValue('<p>PT -001 B is fluctuating </p>'), 'PT -001 B is fluctuating')
  assert.equal(normalizeCellValue('5 < 6 and 7 > 3'), '5 < 6 and 7 > 3')
})
