import { useMemo, useState } from 'react'
import { TableColumnHead } from '../shared/ListTableChrome'
import '../shared/ListTableChrome.css'
import { isColumnFilterActive, matchesColumnFilter } from '../../lib/columnFilter'
import { useTableColumnPrefs } from '../../hooks/useTableColumnPrefs'
import {
  formatHoursCell,
  formatNumberCell,
  formatPctCell,
  formatRateCell,
} from './reliabilityFormat'
import ReliabilityTableToolbar, { ReliabilityColumnPicker } from './ReliabilityTableToolbar'
import { columnHeaderLabel } from '../../lib/pickerFields'

const PLANT_SUMMARY_COLUMNS = [
  { id: 'parameter', label: 'Parameter', defaultVisible: true },
  { id: 'result', label: 'Result', defaultVisible: true },
]

function filterKind(columnId) {
  return columnId === 'result' ? 'number' : 'text'
}

function filterCell(row, columnId) {
  return columnId === 'result' ? row.raw : row[columnId]
}

function buildRows(plantSummary, evaluationHours) {
  if (!plantSummary) return []
  const t = evaluationHours ?? plantSummary.evaluationHours ?? 100
  return [
    { parameter: 'Equipment Included', result: formatNumberCell(plantSummary.equipmentIncluded), raw: plantSummary.equipmentIncluded },
    { parameter: 'Total Running Hours', result: formatHoursCell(plantSummary.totalRunningHours), raw: plantSummary.totalRunningHours },
    { parameter: 'Breakdown Events', result: formatNumberCell(plantSummary.breakdownEvents), raw: plantSummary.breakdownEvents },
    { parameter: 'Completed Repairs', result: formatNumberCell(plantSummary.completedRepairs), raw: plantSummary.completedRepairs },
    { parameter: 'Calendar Breakdown Hours', result: formatHoursCell(plantSummary.calendarBreakdownHours), raw: plantSummary.calendarBreakdownHours },
    { parameter: 'Operational Breakdown Hours', result: formatHoursCell(plantSummary.operationalBreakdownHours), raw: plantSummary.operationalBreakdownHours },
    { parameter: 'Verified Active Repair Hours', result: formatHoursCell(plantSummary.verifiedActiveRepairHours), raw: plantSummary.verifiedActiveRepairHours },
    { parameter: 'Other Elapsed Hours', result: formatHoursCell(plantSummary.otherElapsedHours), raw: plantSummary.otherElapsedHours },
    { parameter: 'Overall Plant Equipment MTBF', result: formatHoursCell(plantSummary.mtbf), raw: plantSummary.mtbf },
    { parameter: 'Overall Plant Equipment MTTR', result: formatHoursCell(plantSummary.mttr), raw: plantSummary.mttr },
    { parameter: 'Overall Plant Equipment Failure Rate', result: formatRateCell(plantSummary.failureRate), raw: plantSummary.failureRate },
    { parameter: `Overall Plant Equipment Reliability (${t} h)`, result: formatPctCell(plantSummary.reliabilityPct), raw: plantSummary.reliabilityPct },
    { parameter: 'Overall Inherent Availability', result: formatPctCell(plantSummary.inherentAvailabilityPct), raw: plantSummary.inherentAvailabilityPct },
    { parameter: 'Overall Operational Availability', result: formatPctCell(plantSummary.operationalAvailabilityPct), raw: plantSummary.operationalAvailabilityPct },
  ]
}

export default function PlantSummaryTable({
  plantSummary,
  evaluationHours,
  terminology,
  exportBusy = false,
  onExportExcel,
  canManage = false,
  onAddManualHours,
}) {
  const items = useMemo(
    () => buildRows(plantSummary, evaluationHours),
    [plantSummary, evaluationHours],
  )
  const [columnFilters, setColumnFilters] = useState({})
  const [sort, setSort] = useState(null)
  const {
    visibleColumnIds,
    columnOrder,
    toggleColumn,
    resetColumns,
    reorderColumns,
    moveColumn,
    saveColumns,
    makeDefaultColumns,
    makingDefault,
  } = useTableColumnPrefs('reliability-plant-summary', PLANT_SUMMARY_COLUMNS)

  const visibleColumns = useMemo(() => {
    const byId = new Map(PLANT_SUMMARY_COLUMNS.map((col) => [col.id, col]))
    return (visibleColumnIds.length ? visibleColumnIds : columnOrder)
      .map((id) => byId.get(id))
      .filter(Boolean)
  }, [visibleColumnIds, columnOrder])

  const filteredSorted = useMemo(() => {
    let next = items
    const activeFilters = Object.entries(columnFilters).filter(([, value]) => isColumnFilterActive(value))
    if (activeFilters.length) {
      next = next.filter((row) => activeFilters.every(([columnId, value]) => (
        matchesColumnFilter(filterCell(row, columnId), value, filterKind(columnId))
      )))
    }
    if (!sort?.id) return next
    const dir = sort.dir === 'desc' ? -1 : 1
    return [...next].sort((left, right) => {
      if (sort.id === 'result') {
        const a = Number.isFinite(Number(left.raw)) && left.raw != null ? Number(left.raw) : null
        const b = Number.isFinite(Number(right.raw)) && right.raw != null ? Number(right.raw) : null
        if (a == null && b == null) return 0
        if (a == null) return 1
        if (b == null) return -1
        return (a - b) * dir
      }
      const a = String(left[sort.id] || '').toLowerCase()
      const b = String(right[sort.id] || '').toLowerCase()
      return a.localeCompare(b) * dir
    })
  }, [items, columnFilters, sort])

  if (!plantSummary) {
    return <div className="company-empty">Select filters to load the plant summary.</div>
  }

  return (
    <div className="reliability-calculator__table-block">
      <ReliabilityTableToolbar
        exportBusy={exportBusy}
        onExportExcel={onExportExcel}
        canManage={canManage}
        onAddManualHours={onAddManualHours}
        columnPicker={(
          <ReliabilityColumnPicker
            columnDefs={PLANT_SUMMARY_COLUMNS}
            visibleColumnIds={visibleColumnIds}
            columnOrder={columnOrder}
            onToggle={toggleColumn}
            onReset={resetColumns}
            onReorder={reorderColumns}
            onMove={moveColumn}
            onSave={saveColumns}
            onMakeDefault={makeDefaultColumns}
            makingDefault={makingDefault}
          />
        )}
      />

      {filteredSorted.length === 0 ? (
        <div className="company-empty">No rows match the column filters.</div>
      ) : (
        <div className="company-table-wrap">
          <div className="company-table-scroll">
            <table className="company-table master-table reliability-summary-table">
              <thead>
                <tr>
                  {visibleColumns.map((col) => (
                    <TableColumnHead
                      key={col.id}
                      columnId={col.id}
                      label={columnHeaderLabel(visibleColumns, col.id)}
                      sort={sort}
                      onSort={setSort}
                      filterKind={filterKind(col.id)}
                      filterValue={columnFilters[col.id] || ''}
                      onFilter={(columnId, value) => {
                        setColumnFilters((prev) => {
                          const next = { ...prev }
                          if (!isColumnFilterActive(value)) delete next[columnId]
                          else next[columnId] = value
                          return next
                        })
                      }}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredSorted.map((row) => (
                  <tr key={row.parameter}>
                    {visibleColumns.map((col) => (
                      <td key={col.id}>{row[col.id]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {terminology ? (
        <p className="reliability-calculator__note">{terminology}</p>
      ) : null}
    </div>
  )
}
