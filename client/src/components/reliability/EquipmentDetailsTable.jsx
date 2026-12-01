import { useMemo, useState } from 'react'
import { TableColumnHead } from '../shared/ListTableChrome'
import { isColumnFilterActive, matchesColumnFilter } from '../../lib/columnFilter'
import '../shared/ListTableChrome.css'
import { useTableColumnPrefs } from '../../hooks/useTableColumnPrefs'
import { useTablePagination } from '../../hooks/useTablePagination'
import TablePagination from '../shared/TablePagination'
import {
  formatNumberCell,
  formatPctCell,
  formatRateCell,
} from './reliabilityFormat'
import { EQUIPMENT_DETAILS_COLUMNS } from './equipmentDetailsColumns'
import { columnHeaderLabel } from '../../lib/pickerFields'
import ReliabilityTableToolbar, { ReliabilityColumnPicker } from './ReliabilityTableToolbar'
import '../shared/StatusCountBar.css'
import '../shared/StatusPhaseBar.css'

const STATUS_PILLS = [
  { id: 'all', label: 'All', color: null },
  { id: 'withFailures', label: 'With failures', color: '#ef4444' },
  { id: 'noFailures', label: 'No failures', color: '#22c55e' },
]

function cellValue(row, columnId) {
  switch (columnId) {
    case 'equipmentCode':
      return row.equipmentCode || '—'
    case 'equipmentName':
      return row.equipmentName || '—'
    case 'plantName':
      return row.plantName || '—'
    case 'departmentName':
      return row.departmentName || '—'
    case 'hoursMethod':
      return row.hoursMethod || 'N/A'
    case 'runningHours':
      return row.runningHours == null ? 'N/A' : formatNumberCell(row.runningHours)
    case 'failures':
      return formatNumberCell(row.failures)
    case 'calendarBdHours':
      return formatNumberCell(row.calendarBdHours)
    case 'operationalBdHours':
      return formatNumberCell(row.operationalBdHours)
    case 'repairHours':
      return formatNumberCell(row.repairHours)
    case 'otherHours':
      return formatNumberCell(row.otherHours)
    case 'mtbf':
      return row.mtbf == null ? 'N/A' : formatNumberCell(row.mtbf)
    case 'mttr':
      return row.mttr == null ? 'N/A' : formatNumberCell(row.mttr)
    case 'failureRate':
      return formatRateCell(row.failureRate).replace(' /h', '')
    case 'reliabilityPct':
      return formatPctCell(row.reliabilityPct)
    case 'inherentPct':
      return formatPctCell(row.inherentPct)
    case 'operationalPct':
      return formatPctCell(row.operationalPct)
    default:
      return '—'
  }
}

const NUMERIC_COLUMNS = new Set([
  'runningHours',
  'failures',
  'calendarBdHours',
  'operationalBdHours',
  'repairHours',
  'otherHours',
  'mtbf',
  'mttr',
  'failureRate',
  'reliabilityPct',
  'inherentPct',
  'operationalPct',
])

function filterKind(columnId) {
  return NUMERIC_COLUMNS.has(columnId) ? 'number' : 'text'
}

function filterCell(row, columnId) {
  if (NUMERIC_COLUMNS.has(columnId)) return row?.[columnId]
  return cellValue(row, columnId)
}

function sortValue(row, columnId) {
  const raw = row?.[columnId]
  if (raw == null || raw === '') return null
  if (typeof raw === 'number') return raw
  const asNum = Number(raw)
  if (Number.isFinite(asNum) && String(raw).trim() !== '') return asNum
  return String(raw).toLowerCase()
}

export default function EquipmentDetailsTable({
  rows,
  exportBusy = false,
  onExportExcel,
  canManage = false,
  onAddManualHours,
}) {
  const items = Array.isArray(rows) ? rows : []
  const [columnFilters, setColumnFilters] = useState({})
  const [sort, setSort] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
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
  } = useTableColumnPrefs('reliability-equipment-details', EQUIPMENT_DETAILS_COLUMNS)

  const visibleColumns = useMemo(() => {
    const byId = new Map(EQUIPMENT_DETAILS_COLUMNS.map((col) => [col.id, col]))
    return (visibleColumnIds.length ? visibleColumnIds : columnOrder)
      .map((id) => byId.get(id))
      .filter(Boolean)
  }, [visibleColumnIds, columnOrder])

  const searched = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return items
    return items.filter((row) => (
      [row.equipmentCode, row.equipmentName, row.plantName, row.departmentName]
        .some((value) => String(value || '').toLowerCase().includes(needle))
    ))
  }, [items, search])

  const statusCounts = useMemo(() => {
    const withFailures = searched.filter((row) => Number(row.failures) > 0).length
    return {
      all: searched.length,
      withFailures,
      noFailures: searched.length - withFailures,
    }
  }, [searched])

  const filteredSorted = useMemo(() => {
    let next = searched
    if (statusFilter === 'withFailures') next = next.filter((row) => Number(row.failures) > 0)
    else if (statusFilter === 'noFailures') next = next.filter((row) => !(Number(row.failures) > 0))
    const activeFilters = Object.entries(columnFilters).filter(([, value]) => isColumnFilterActive(value))
    if (activeFilters.length) {
      next = next.filter((row) => activeFilters.every(([columnId, value]) => (
        matchesColumnFilter(filterCell(row, columnId), value, filterKind(columnId))
      )))
    }
    if (!sort?.id) return next
    const dir = sort.dir === 'desc' ? -1 : 1
    return [...next].sort((left, right) => {
      const a = sortValue(left, sort.id)
      const b = sortValue(right, sort.id)
      if (a == null && b == null) return 0
      if (a == null) return 1
      if (b == null) return -1
      if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir
      return String(a).localeCompare(String(b)) * dir
    })
  }, [searched, statusFilter, columnFilters, sort])

  const pagination = useTablePagination(filteredSorted.length, {
    resetKey: `${JSON.stringify(columnFilters)}|${sort?.id || ''}|${sort?.dir || ''}|${items.length}|${search}|${statusFilter}`,
  })
  const pageRows = pagination.paginate(filteredSorted)

  return (
    <div className="reliability-calculator__table-block">
      <ReliabilityTableToolbar
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Search equipment...',
          ariaLabel: 'Search equipment',
        }}
        exportBusy={exportBusy}
        onExportExcel={onExportExcel}
        canManage={canManage}
        onAddManualHours={onAddManualHours}
        columnPicker={(
          <ReliabilityColumnPicker
            columnDefs={EQUIPMENT_DETAILS_COLUMNS}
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

      <ul className="status-count-bar reliability-calculator__status-bar" aria-label="Filter equipment by failures">
        {STATUS_PILLS.map((pill) => {
          const active = statusFilter === pill.id
          return (
            <li key={pill.id}>
              <button
                type="button"
                className={`status-count-bar__item status-count-bar__item--button${active ? ' status-count-bar__item--active' : ''}${statusCounts[pill.id] === 0 && pill.id !== 'all' ? ' status-phase-bar__item--muted' : ''}`}
                aria-pressed={active}
                onClick={() => setStatusFilter(pill.id)}
              >
                {pill.color ? (
                  <span className="status-count-bar__dot" style={{ background: pill.color }} aria-hidden="true" />
                ) : null}
                <span className="status-count-bar__label">{pill.label}</span>
                <span className="status-count-bar__count">{statusCounts[pill.id]}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {filteredSorted.length === 0 ? (
        <div className="company-empty">
          {items.length === 0 ? 'No equipment matches these filters.' : 'No rows match the column filters.'}
        </div>
      ) : (
        <div className="company-table-wrap">
          <div className="company-table-scroll">
            <table className="company-table master-table reliability-details-table">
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
                {pageRows.map((row) => (
                  <tr key={row.equipmentId || `${row.equipmentCode}-${row.equipmentName}`}>
                    {visibleColumns.map((col) => (
                      <td key={col.id}>{cellValue(row, col.id)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <TablePagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        pageSize={pagination.pageSize}
        totalCount={filteredSorted.length}
        rangeStart={pagination.rangeStart}
        rangeEnd={pagination.rangeEnd}
        onPageChange={pagination.onPageChange}
        onPageSizeChange={pagination.onPageSizeChange}
      />
      <p className="reliability-calculator__note">
        Equipment without failures: MTBF and estimated Reliability are N/A.
      </p>
    </div>
  )
}
