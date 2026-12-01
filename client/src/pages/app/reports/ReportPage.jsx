import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import ReportsLayout from '../../../components/reports/ReportsLayout'
import ReportsFilters, { countActiveReportFilters } from '../../../components/reports/ReportsFilters'
import ReportScheduleModal from '../../../components/reports/ReportScheduleModal'
import ReportSendNowModal from '../../../components/reports/ReportSendNowModal'
import { useOrg } from '../../../hooks/useOrg'
import { usePermissions } from '../../../hooks/usePermissions'
import { useCatalogFields } from '../../../hooks/useCatalogFields'
import { useTableColumnPrefs } from '../../../hooks/useTableColumnPrefs'
import { columnHeaderLabel, mergePickerColumns } from '../../../lib/pickerFields'
import { orgPath } from '../../../config/navigation'
import {
  createCustomReport,
  deleteCustomReport,
  downloadReportXlsx,
  downloadReportPdf,
  generateReadyReport,
  getCustomReport,
  getReport,
  getReportFilters,
  listCustomReports,
  sendReportNow,
  updateCustomReport,
} from '../../../lib/api-reports'
import { downloadBlobFile } from '../../../lib/api'
import { asListArray } from '../../../lib/listResponse'
import { notifyCustomReportsChanged } from '../../../lib/reportNavEvents'
import {
  columnsForReportKey,
  defaultReportDateRange,
  defaultReportFilters,
  formatKpiDelta,
  formatReportCell,
  isKnownReportType,
  kindForReportKey,
  LEGACY_REPORT_KEYS,
  REPORT_TITLES,
  REPORT_TYPE_OPTIONS,
  reportUsesCatalogFields,
  UNIFIED_REPORT_KEY,
} from '../../../lib/reportColumns'
import TableColumnPicker from '../../../components/shared/TableColumnPicker'
import TableEmptyRow from '../../../components/shared/TableEmptyRow'
import TruncatedText from '../../../components/shared/TruncatedText'
import { VirtualTableBody } from '../../../components/shared/VirtualTableBody'
import { useOrgStatusOptions } from '../../../hooks/useOrgStatusOptions'
import { formatWorkOrderStatusLabel } from '../../../lib/workOrderStatusLabel'
import '../../../components/company/CompanyShared.css'
import '../../../components/reports/ReportsLayout.css'
import { useConfirmDelete } from '../../../hooks/useConfirmDelete'

function sameIds(a = [], b = []) {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

function storedLocation(locationId) {
  return locationId && locationId !== 'all' ? locationId : null
}

const KPI_META = {
  total: {
    iconClass: 'reports-kpi__icon--red',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <path d="M6 3H14L18 7V18C18 18.55 17.55 19 17 19H5C4.45 19 4 18.55 4 18V4C4 3.45 4.45 3 5 3H6Z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 11H14M8 14H12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  open: {
    iconClass: 'reports-kpi__icon--yellow',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <rect x="5" y="3" width="12" height="16" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 8H14M8 11H14M8 14H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  in_progress: {
    iconClass: 'reports-kpi__icon--blue',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7.25" stroke="currentColor" strokeWidth="1.5" />
        <path d="M11 7.5V11L13.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  completed: {
    iconClass: 'reports-kpi__icon--green',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7.25" stroke="currentColor" strokeWidth="1.5" />
        <path d="M7.5 11.2L10 13.7L14.5 8.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  overdue: {
    iconClass: 'reports-kpi__icon--red',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <path d="M11 4.5L19 18.5H3L11 4.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M11 9.5V12.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="11" cy="15.25" r="0.8" fill="currentColor" />
      </svg>
    ),
  },
}

function ReportCell({ columnId, value, row, statusLabels, reportKind }) {
  if (columnId === 'wo_number' || columnId === 'request_number' || columnId === 'plan_number') {
    return (
      <TruncatedText className="company-table__name" text={value || '—'}>
        {value || '—'}
      </TruncatedText>
    )
  }
  if (columnId === 'status') {
    const label = reportKind === 'unified' || reportKind === 'scheduled'
      ? formatWorkOrderStatusLabel(row, statusLabels)
      : formatReportCell(columnId, value)
    return <span className={`wo-status wo-status--${row.status || 'draft'}`}>{label}</span>
  }
  if (columnId === 'priority' || columnId === 'order_type') {
    const key = String(value || '').toLowerCase()
    return <span className={`reports-pill reports-pill--${key}`}>{formatReportCell(columnId, value)}</span>
  }
  if (columnId === 'progress_percent') {
    const pct = Number.isFinite(Number(value)) ? Number(value) : 0
    return (
      <div className="wo-progress" title={`${pct}%`}>
        <div className="wo-progress__track">
          <span className="wo-progress__fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="wo-progress__value">{pct}%</span>
      </div>
    )
  }
  const text = formatReportCell(columnId, value)
  return <TruncatedText text={text}>{text}</TruncatedText>
}

function validColumnIds(columnDefs, ids) {
  const allowed = new Set(columnDefs.map((col) => col.id))
  return (Array.isArray(ids) ? ids : []).filter((id) => allowed.has(id))
}

function toQuery(filters, search) {
  const catalogFilters = filters.catalog_filters && typeof filters.catalog_filters === 'object'
    ? Object.fromEntries(
      Object.entries(filters.catalog_filters).filter(([, value]) => String(value || '').trim()),
    )
    : undefined
  return {
    dateFrom: filters.from_date || undefined,
    dateTo: filters.to_date || undefined,
    locationId: filters.facility_id || undefined,
    facilityId: filters.facility_id || undefined,
    search: search || undefined,
    orderType: filters.order_type || undefined,
    orderFrom: filters.order_from || undefined,
    orderTo: filters.order_to || undefined,
    equipmentId: filters.equipment_id || undefined,
    catalogFilters: catalogFilters && Object.keys(catalogFilters).length ? catalogFilters : undefined,
    priority: filters.priority || undefined,
    status: filters.status || undefined,
    jobNature: filters.job_nature || undefined,
    createdBy: filters.created_by || undefined,
    reportedBy: filters.reported_by || undefined,
    assignedTo: filters.assigned_to || undefined,
  }
}

export default function ReportPage() {
  const { requestDelete, deleteModal } = useConfirmDelete()
  const navigate = useNavigate()
  const { reportKey: routeReportKey, customId: routeCustomId } = useParams()
  const { org } = useOrg()
  const {
    canCreate,
    canUpdate,
    canDelete,
  } = usePermissions()
  const canManageCustom = (
    canCreate('reports_custom')
    || canUpdate('reports_custom')
    || canDelete('reports_custom')
  )
  const canSchedule = canCreate('reports_schedules')
  const canSendNow = canCreate('reports_send')
  const canGenerateReady = canCreate('reports_ready')

  const routeIsLegacy = Boolean(routeReportKey && LEGACY_REPORT_KEYS.has(routeReportKey))
  const routeIsUnknown = Boolean(
    routeReportKey && !routeCustomId && !isKnownReportType(routeReportKey) && !LEGACY_REPORT_KEYS.has(routeReportKey),
  )
  const initialReportKey = (
    routeReportKey && isKnownReportType(routeReportKey)
      ? routeReportKey
      : UNIFIED_REPORT_KEY
  )
  const [reportKey, setReportKey] = useState(initialReportKey)
  const reportKind = kindForReportKey(reportKey)
  const title = REPORT_TITLES[reportKey] || 'Reports'
  const catalogFields = useCatalogFields()
  const columnDefs = useMemo(() => {
    const base = columnsForReportKey(reportKey)
    if (!reportUsesCatalogFields(reportKey)) return base
    // Same dynamic catalog parents as Asset Master / WR list (Equipment Location, Equipment name, …).
    return mergePickerColumns(base, catalogFields)
  }, [reportKey, catalogFields])
  const columnTableId = useMemo(() => `report-${reportKey}`, [reportKey])
  const {
    visibleColumnIds: selectedColumnIds,
    columnOrder,
    toggleColumn,
    resetColumns,
    reorderColumns,
    moveColumn,
    saveColumns,
    applyVisibleOrder,
    makeDefaultColumns,
    makingDefault,
    prefsReady,
  } = useTableColumnPrefs(columnTableId, columnDefs)
  const statusEntity = reportKind === 'work_request'
    ? 'work_request'
    : reportKind === 'pm_plan'
      ? 'pm_plan'
      : reportKind === 'task'
        ? 'task'
        : 'work_order'
  const { labelByKey: statusLabels } = useOrgStatusOptions(statusEntity, { includeInactive: true })
  const defaults = useMemo(() => defaultReportDateRange(), [])
  const initialFilters = useMemo(() => defaultReportFilters(defaults), [defaults])

  const [draftFilters, setDraftFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [filterOptions, setFilterOptions] = useState(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [generatingReady, setGeneratingReady] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [sendNowOpen, setSendNowOpen] = useState(false)
  const [sendingNow, setSendingNow] = useState(false)

  const [customReports, setCustomReports] = useState([])
  const [selectedCustomId, setSelectedCustomId] = useState('')
  const [customName, setCustomName] = useState('')
  const [savingCustom, setSavingCustom] = useState(false)

  const selectedCustom = customReports.find((item) => item.id === selectedCustomId) || null
  const canSelectLocation = filterOptions?.can_select_location !== false
    && Boolean(report?.filters?.can_select_location !== false)
  const locationDirty = canSelectLocation
    && storedLocation(appliedFilters.facility_id) !== (selectedCustom?.location_id || null)
  const customDirty = !selectedCustom
    || selectedCustom.name !== customName.trim()
    || locationDirty
    || !sameIds(validColumnIds(columnDefs, selectedCustom.columns), selectedColumnIds)

  const applyCustom = useCallback((custom, defs, { keepLocation = false } = {}) => {
    if (!custom) {
      setSelectedCustomId('')
      setCustomName('')
      resetColumns()
      if (!keepLocation) {
        setDraftFilters((prev) => ({ ...prev, facility_id: prev.facility_id }))
        setAppliedFilters((prev) => ({ ...prev, facility_id: prev.facility_id }))
      }
      return
    }
    setSelectedCustomId(custom.id)
    setCustomName(custom.name)
    const cols = validColumnIds(defs, custom.columns)
    applyVisibleOrder(cols.length ? cols : defs.map((col) => col.id))
    if (!keepLocation) {
      const facilityId = custom.location_id || ''
      setDraftFilters((prev) => ({ ...prev, facility_id: facilityId }))
      setAppliedFilters((prev) => ({ ...prev, facility_id: facilityId }))
    }
  }, [applyVisibleOrder, resetColumns])

  const reloadCustomReports = useCallback(async (preferredId) => {
    const data = await listCustomReports(reportKey)
    const items = asListArray(data)
    setCustomReports(items)
    return items.find((item) => item.id === preferredId) || items[0] || null
  }, [reportKey])

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(handle)
  }, [search])

  useEffect(() => {
    if (routeCustomId) return
    const nextKey = routeReportKey && isKnownReportType(routeReportKey)
      ? routeReportKey
      : UNIFIED_REPORT_KEY
    if (nextKey !== reportKey) setReportKey(nextKey)
  }, [routeReportKey, routeCustomId, reportKey])

  useEffect(() => {
    if (!routeCustomId) return undefined
    let cancelled = false
    async function loadSaved() {
      try {
        const custom = await getCustomReport(routeCustomId)
        if (cancelled || !custom?.report_key) return
        setReportKey(custom.report_key)
        setSelectedCustomId(custom.id)
        setCustomName(custom.name || '')
        if (custom.location_id) {
          setDraftFilters((prev) => ({ ...prev, facility_id: custom.location_id }))
          setAppliedFilters((prev) => ({ ...prev, facility_id: custom.location_id }))
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
    }
    loadSaved()
    return () => { cancelled = true }
  }, [routeCustomId])

  useEffect(() => {
    let cancelled = false
    async function loadOptions() {
      try {
        const data = await getReportFilters(reportKey)
        if (cancelled) return
        setFilterOptions(data)
        if (!data?.can_select_location && data?.location_id) {
          setDraftFilters((prev) => (
            prev.facility_id === data.location_id ? prev : { ...prev, facility_id: data.location_id }
          ))
          setAppliedFilters((prev) => (
            prev.facility_id === data.location_id ? prev : { ...prev, facility_id: data.location_id }
          ))
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
    }
    loadOptions()
    return () => { cancelled = true }
  }, [reportKey])

  useEffect(() => {
    let cancelled = false
    setReport(null)
    if (!routeCustomId) {
      setSelectedCustomId('')
      setCustomName('')
    }
    async function loadCustoms() {
      try {
        const data = await listCustomReports(reportKey)
        if (cancelled) return
        const items = asListArray(data)
        setCustomReports(items)
        if (routeCustomId) {
          const matched = items.find((item) => item.id === routeCustomId)
          if (matched && prefsReady) applyCustom(matched, columnDefs)
          return
        }
        // Keep personal/org column prefs; only attach the first saved view's metadata.
        const first = items[0] || null
        if (!first) return
        setSelectedCustomId(first.id)
        setCustomName(first.name)
        if (first.location_id) {
          setDraftFilters((prev) => ({ ...prev, facility_id: first.location_id }))
          setAppliedFilters((prev) => ({ ...prev, facility_id: first.location_id }))
        }
      } catch (err) {
        if (!cancelled) {
          setCustomReports([])
          setError(err.message)
        }
      }
    }
    loadCustoms()
    return () => { cancelled = true }
  }, [columnDefs, applyCustom, reportKey, routeCustomId, prefsReady])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const data = await getReport(reportKey, toQuery(appliedFilters, debouncedSearch))
        if (cancelled) return
        setReport(data)
        if (!data?.filters?.can_select_location && data?.filters?.location_id) {
          const lockedId = data.filters.location_id
          setDraftFilters((prev) => (
            prev.facility_id === lockedId ? prev : { ...prev, facility_id: lockedId }
          ))
          setAppliedFilters((prev) => (
            prev.facility_id === lockedId ? prev : { ...prev, facility_id: lockedId }
          ))
        }
      } catch (err) {
        if (!cancelled) {
          setReport(null)
          setError(err.message)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    if (appliedFilters.from_date && appliedFilters.to_date) {
      load()
    } else {
      setLoading(false)
    }
    return () => { cancelled = true }
  }, [appliedFilters, debouncedSearch, reportKey])

  const visibleCols = selectedColumnIds
    .map((id) => columnDefs.find((col) => col.id === id))
    .filter(Boolean)
  const rows = report?.rows || []
  const kpis = report?.kpis || []

  const customPayload = () => ({
    name: customName,
    columns: selectedColumnIds,
    location_id: storedLocation(appliedFilters.facility_id),
  })

  const reportPath = useCallback((key, customId = '') => {
    const slug = org?.slug || ''
    if (customId) return `/${slug}/reports/saved/${customId}`
    if (!key || key === UNIFIED_REPORT_KEY) return `/${slug}/reports`
    return `/${slug}/reports/${key}`
  }, [org?.slug])

  const saveCustom = async ({ asNew = false } = {}) => {
    setSavingCustom(true)
    setError(null)
    try {
      const saved = asNew || !selectedCustomId
        ? await createCustomReport(reportKey, customPayload())
        : await updateCustomReport(selectedCustomId, customPayload())
      const matched = await reloadCustomReports(saved.id)
      applyCustom(matched || saved, columnDefs, { keepLocation: true })
      notifyCustomReportsChanged()
      navigate(reportPath(reportKey, saved.id), { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingCustom(false)
    }
  }

  const removeCustom = async () => {
    if (!selectedCustomId) return
    if (!(await requestDelete({ title: 'Delete report', message: 'Delete this custom report? Schedules that use it must be removed first.' }))) return
    setSavingCustom(true)
    setError(null)
    try {
      await deleteCustomReport(selectedCustomId)
      const next = await reloadCustomReports()
      applyCustom(next, columnDefs)
      notifyCustomReportsChanged()
      navigate(reportPath(reportKey), { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingCustom(false)
    }
  }

  const downloadPayload = () => ({
    ...(selectedCustomId && !customDirty ? { custom_report_id: selectedCustomId } : {}),
    ...Object.fromEntries(
      Object.entries({
        date_from: appliedFilters.from_date,
        date_to: appliedFilters.to_date,
        search: debouncedSearch || undefined,
        location_id: appliedFilters.facility_id || undefined,
        facility_id: appliedFilters.facility_id || undefined,
        order_type: appliedFilters.order_type || undefined,
        order_from: appliedFilters.order_from || undefined,
        order_to: appliedFilters.order_to || undefined,
        equipment_id: appliedFilters.equipment_id || undefined,
        catalog_filters: appliedFilters.catalog_filters
          && Object.keys(appliedFilters.catalog_filters).length
          ? appliedFilters.catalog_filters
          : undefined,
        priority: appliedFilters.priority || undefined,
        status: appliedFilters.status || undefined,
        job_nature: appliedFilters.job_nature || undefined,
        created_by: appliedFilters.created_by || undefined,
        reported_by: appliedFilters.reported_by || undefined,
        assigned_to: appliedFilters.assigned_to || undefined,
        columns: selectedColumnIds,
      }).filter(([, value]) => value != null && value !== ''),
    ),
  })

  const downloadFile = async (kind) => {
    setDownloading(true)
    setError(null)
    setSuccess(null)
    try {
      const file = kind === 'xlsx'
        ? await downloadReportXlsx(reportKey, downloadPayload())
        : await downloadReportPdf(reportKey, downloadPayload())
      downloadBlobFile({
        blob: file.blob,
        filename: file.filename || (kind === 'xlsx' ? 'report.xlsx' : 'report.pdf'),
      })
    } catch (err) {
      const message = err?.message || 'Could not download report'
      // Firefox surfaces aborted/CORS/large-response failures as NetworkError.
      setError(
        /NetworkError|Failed to fetch|network/i.test(message)
          ? 'Could not download the report. Check your connection and try again. If this keeps happening, narrow the date range or columns and retry.'
          : message,
      )
    } finally {
      setDownloading(false)
    }
  }

  const generateReady = async () => {
    setGeneratingReady(true)
    setError(null)
    setSuccess(null)
    try {
      const row = await generateReadyReport(reportKey, downloadPayload())
      setSuccess({
        message: `Ready report “${row.name}” was generated.`,
        readyId: row.id,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setGeneratingReady(false)
    }
  }

  const onSelectCustom = (id) => {
    const custom = customReports.find((item) => item.id === id)
    applyCustom(custom || null, columnDefs)
    navigate(reportPath(reportKey, id || ''))
  }

  const handleSearch = () => {
    setAppliedFilters({ ...draftFilters })
  }

  const handleClear = () => {
    const next = defaultReportFilters(defaults)
    if (!canSelectLocation && (filterOptions?.location_id || appliedFilters.facility_id)) {
      next.facility_id = filterOptions?.location_id || appliedFilters.facility_id
    }
    setDraftFilters(next)
    setAppliedFilters(next)
    setSearch('')
  }

  if (routeIsLegacy || routeIsUnknown) {
    return <Navigate to={`/${org?.slug || ''}/reports`} replace />
  }

  return (
    <>
      <ReportsLayout
        title={title}
        subtitle={report ? `${report.total} row${report.total === 1 ? '' : 's'} · ${report.org_name}` : `${title} report`}
        search={search}
        onSearchChange={setSearch}
        reportKey={reportKey}
        reportTypeOptions={REPORT_TYPE_OPTIONS}
        onReportKeyChange={(nextKey) => {
          if (!nextKey || nextKey === reportKey) return
          setSearch('')
          setDebouncedSearch('')
          setDraftFilters((prev) => ({
            ...defaultReportFilters(defaults),
            facility_id: canSelectLocation ? '' : prev.facility_id,
          }))
          setAppliedFilters((prev) => ({
            ...defaultReportFilters(defaults),
            facility_id: canSelectLocation ? '' : prev.facility_id,
          }))
          navigate(reportPath(nextKey))
        }}
        customReports={customReports}
        selectedCustomId={selectedCustomId}
        onSelectCustom={onSelectCustom}
        customName={customName}
        onCustomNameChange={setCustomName}
        canManageCustom={canManageCustom}
        onSaveCustom={() => saveCustom()}
        onSaveAsCustom={() => saveCustom({ asNew: true })}
        onDeleteCustom={removeCustom}
        savingCustom={savingCustom}
        customDirty={Boolean(selectedCustomId && customDirty)}
        hasColumns={selectedColumnIds.length > 0}
        onDownloadPdf={() => downloadFile('pdf')}
        onDownloadXlsx={() => downloadFile('xlsx')}
        downloading={downloading}
        downloadDisabled={false}
        canDownload={Boolean(appliedFilters.from_date && appliedFilters.to_date)}
        canGenerateReady={canGenerateReady}
        onGenerateReady={generateReady}
        generatingReady={generatingReady}
        canSchedule={canSchedule}
        onSchedule={() => setScheduleOpen(true)}
        canSendNow={canSendNow}
        onSendNow={() => {
          setSendNowOpen(true)
        }}
        filterActiveCount={countActiveReportFilters(
          appliedFilters,
          canSelectLocation ? '' : (filterOptions?.location_id || appliedFilters.facility_id),
        )}
        columnPicker={(
          <TableColumnPicker
            columnDefs={columnDefs}
            visibleColumnIds={selectedColumnIds}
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
        filters={({ onApplied, onClose } = {}) => (
          <ReportsFilters
            filters={draftFilters}
            onChange={setDraftFilters}
            options={filterOptions || {}}
            canSelectLocation={canSelectLocation}
            reportKind={reportKind}
            activeCount={countActiveReportFilters(
              appliedFilters,
              canSelectLocation ? '' : (filterOptions?.location_id || appliedFilters.facility_id),
            )}
            onSearch={handleSearch}
            onClear={handleClear}
            onApplied={onApplied}
            onClose={onClose}
          />
        )}
      >
        {error && <div className="wo-alert wo-alert--error" role="alert">{error}</div>}
        {success && (
          <div className="wo-alert wo-alert--success" role="status">
            {success.message}
            {' '}
            {org?.slug && (
              <Link to={orgPath(org.slug, 'reports/ready')}>Open Ready Reports</Link>
            )}
          </div>
        )}

        {loading ? (
          <div className="company-loading">Loading report…</div>
        ) : (
          <>
            <div className="reports-kpi-grid">
              {kpis.map((kpi) => {
                const deltaText = formatKpiDelta(kpi)
                const deltaClass = Number(kpi.delta) > 0
                  ? 'reports-kpi__sub--up'
                  : Number(kpi.delta) < 0
                    ? 'reports-kpi__sub--down'
                    : ''
                const meta = KPI_META[kpi.key] || KPI_META.total
                return (
                  <div key={kpi.key} className="reports-kpi">
                    <div>
                      <span className="reports-kpi__label">{kpi.label}</span>
                      <span className="reports-kpi__value">
                        {typeof kpi.value === 'number' ? kpi.value.toLocaleString() : kpi.value}
                      </span>
                      {deltaText ? (
                        <div className={`reports-kpi__sub ${deltaClass}`.trim()}>{deltaText}</div>
                      ) : null}
                    </div>
                    <div className={`reports-kpi__icon ${meta.iconClass}`}>{meta.icon}</div>
                  </div>
                )
              })}
            </div>

            <div className="company-panel reports-results">
              <div className="reports-results__head">
                <div>
                  <h2 className="reports-results__title">Results</h2>
                  <p className="reports-results__meta">
                    {report?.total != null
                      ? `${report.total.toLocaleString()} row${report.total === 1 ? '' : 's'}${report?.truncated ? ' (preview capped — download for full export)' : ''}`
                      : 'Filtered report rows'}
                  </p>
                </div>
                <span className="reports-results__hint">Swipe table sideways</span>
              </div>
              <div className="reports-table-wrap company-table-wrap">
                <div className="company-table-scroll">
                  <table className="company-table master-table reports-table">
                    <thead>
                      <tr>
                        {visibleCols.map((col) => (
                          <th key={col.id}>{columnHeaderLabel(visibleCols, col.id)}</th>
                        ))}
                      </tr>
                    </thead>
                    {rows.length === 0 ? (
                      <tbody>
                        <TableEmptyRow colSpan={Math.max(visibleCols.length, 1)}>
                          <p>No rows for this period.</p>
                          <p className="wo-page__empty-hint">Try adjusting the filters and tap Search.</p>
                        </TableEmptyRow>
                      </tbody>
                    ) : (
                      <VirtualTableBody
                        items={rows}
                        renderRow={(row) => (
                          <tr key={row.id}>
                            {visibleCols.map((col) => (
                              <td key={col.id}>
                                <ReportCell
                                  columnId={col.id}
                                  value={row[col.id]}
                                  row={row}
                                  statusLabels={statusLabels}
                                  reportKind={reportKind}
                                />
                              </td>
                            ))}
                          </tr>
                        )}
                      />
                    )}
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </ReportsLayout>

      {sendNowOpen && (
        <ReportSendNowModal
          title={title}
          sending={sendingNow}
          onClose={() => setSendNowOpen(false)}
          onSend={async (emails) => {
            setSendingNow(true)
            try {
              await sendReportNow(reportKey, {
                ...downloadPayload(),
                emails,
              })
              setSendNowOpen(false)
            } finally {
              setSendingNow(false)
            }
          }}
        />
      )}

      {scheduleOpen && (
        <ReportScheduleModal
          reportKey={reportKey}
          title={title}
          customReports={customReports}
          defaultCustomId={selectedCustomId}
          onClose={() => setScheduleOpen(false)}
        />
      )}
      {deleteModal}
    </>
  )
}
