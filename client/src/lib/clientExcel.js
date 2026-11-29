import { downloadBlobFile } from './api'
import { XLSX_CONTENT_TYPE } from '../../../shared/excelLayout.js'

function xlsxName(filename) {
  const base = String(filename || 'export').replace(/\.(csv|xlsx)$/i, '').trim() || 'export'
  return `${base}.xlsx`
}

/**
 * Build a formatted .xlsx from in-memory rows and download it.
 * Same layout rules as server exports (shared/excelLayout.js). The small writer
 * is lazy-loaded so it stays out of the main bundle.
 * Column defs: `{ label, id? , value?(row), kind?: 'long' | 'short' }`.
 */
export async function downloadClientExcel(filename, rows, columns) {
  try {
    const { buildClientExcelBytes } = await import('./clientExcelBytes.js')
    const bytes = buildClientExcelBytes(filename, rows, columns)
    const blob = new Blob([bytes], { type: XLSX_CONTENT_TYPE })
    downloadBlobFile({ blob, filename: xlsxName(filename) })
  } catch (err) {
    console.error('[excel-export] failed to build workbook', err)
    window.alert('Could not create the Excel file. Please try again.')
  }
}
