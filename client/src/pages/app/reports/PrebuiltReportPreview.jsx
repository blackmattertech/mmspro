import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import PrebuiltReportFiltersForm from '../../../components/reports/PrebuiltReportFiltersForm'
import ReportScheduleModal from '../../../components/reports/ReportScheduleModal'
import NavIcon from '../../../components/layout/NavIcon'
import { useOrg } from '../../../hooks/useOrg'
import { usePermissions } from '../../../hooks/usePermissions'
import { orgPath } from '../../../config/navigation'
import {
  downloadReportPdf,
  downloadReportXlsx,
  generateReadyReport,
  getReport,
  getReportFilters,
  listCustomReports,
} from '../../../lib/api-reports'
import { downloadBlobFile } from '../../../lib/api'
import { asListArray } from '../../../lib/listResponse'
import { formatDisplayDate } from '../../../lib/displayDate'
import { columnsForReportKey, REPORT_TITLES } from '../../../lib/reportColumns'
import {
  emptyPrebuiltFilters,
  getPrebuiltReport,
  isPrebuiltReportKey,
} from '../../../lib/prebuiltReportCatalog'
import {
  buildPrebuiltExportBody,
  buildPrebuiltReportQuery,
  encodePrebuiltFilters,
  parsePrebuiltFiltersParam,
  prebuiltFilterSummary,
  prebuiltOutputItems,
  resolvePrebuiltStep,
  validatePrebuiltFilters,
} from '../../../lib/prebuiltReportWorkflow'
import { renderPrebuiltCharts } from './PrebuiltReportCharts'
import '../../../components/company/CompanyShared.css'
import '../../../components/workorders/WorkOrdersPage.css'
import '../../../components/reports/ReportsLayout.css'
import './ReportReadyPage.css'
import './PrebuiltReportPreview.css'

const PAGE_SIZE = 25

function Stepper({ step }) {
  return (
    <div className="prebuilt-gen__stepper" aria-label="Report generation steps">
      <div className={`prebuilt-gen__step${step === 'configure' ? ' is-active' : ' is-done'}`}>
        <span className="prebuilt-gen__step-num">1</span>
        <span>Configure Report</span>
      </div>
      <div className="prebuilt-gen__step-line" aria-hidden />
      <div className={`prebuilt-gen__step${step === 'preview' ? ' is-active' : ''}`}>
        <span className="prebuilt-gen__step-num">2</span>
        <span>View Report</span>
      </div>
    </div>
  )
}

export default function PrebuiltReportPreview() {
  const { reportKey } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { org } = useOrg()
  const navigate = useNavigate()
  const { canCreate } = usePermissions()
  const canGenerateReady = canCreate('reports_ready')
  const canSchedule = canCreate('reports_schedules')

  const reportMeta = useMemo(() => getPrebuiltReport(reportKey), [reportKey])
  const step = useMemo(() => resolvePrebuiltStep(searchParams), [searchParams])
  const urlFilters = useMemo(
    () => parsePrebuiltFiltersParam(searchParams.get('f'), reportMeta),
    [searchParams, reportMeta],
  )

  const [draftFilters, setDraftFilters] = useState(urlFilters)
  const [filterOptions, setFilterOptions] = useState({})
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [configError, setConfigError] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [sortKey, setSortKey] = useState('')
  const [sortDir, setSortDir] = useState('asc')
  const [busy, setBusy] = useState('')
  const [showSchedule, setShowSchedule] = useState(false)
  const [customReports, setCustomReports] = useState([])
  const [success, setSuccess] = useState('')

  const title = reportMeta?.name || REPORT_TITLES[reportKey] || reportKey
  const periodLabel = (urlFilters.from_date || urlFilters.to_date)
    ? `Reporting Period: ${formatDisplayDate(urlFilters.from_date)} – ${formatDisplayDate(urlFilters.to_date)}`
    : 'Generate and view report'
  const appliedSummary = prebuiltFilterSummary(urlFilters, filterOptions)
  const outputItems = prebuiltOutputItems(reportMeta)

  useEffect(() => {
    if (!isPrebuiltReportKey(reportKey)) {
      navigate(org?.slug ? orgPath(org.slug, 'reports/ready') : '/', { replace: true })
    }
  }, [reportKey, org?.slug, navigate])

  useEffect(() => {
    setDraftFilters(urlFilters)
  }, [urlFilters])

  useEffect(() => {
    if (!isPrebuiltReportKey(reportKey)) return undefined
    let cancelled = false
    setOptionsLoading(true)
    getReportFilters(reportKey)
      .then((data) => {
        if (!cancelled) setFilterOptions(data || {})
      })
      .catch((err) => {
        if (!cancelled) {
          setFilterOptions({})
          setError(err.message || 'Failed to load filter options')
        }
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false)
      })
    return () => { cancelled = true }
  }, [reportKey])

  const loadPreview = useCallback(async () => {
    if (!isPrebuiltReportKey(reportKey) || step !== 'preview') return
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const data = await getReport(reportKey, buildPrebuiltReportQuery(urlFilters))
      setPayload(data || null)
      setPage(1)
      setSearch('')
    } catch (err) {
      setError(err.message || 'Failed to load report')
      setPayload(null)
    } finally {
      setLoading(false)
    }
  }, [reportKey, step, urlFilters])

  useEffect(() => {
    if (step === 'preview') loadPreview()
    else setPayload(null)
  }, [step, loadPreview])

  useEffect(() => {
    if (!isPrebuiltReportKey(reportKey) || !canSchedule) {
      setCustomReports([])
      return undefined
    }
    let cancelled = false
    listCustomReports(reportKey)
      .then((data) => {
        if (!cancelled) setCustomReports(asListArray(data))
      })
      .catch(() => {
        if (!cancelled) setCustomReports([])
      })
    return () => { cancelled = true }
  }, [reportKey, canSchedule])

  const columns = useMemo(() => {
    const base = columnsForReportKey(reportKey)
    const dynamic = Array.isArray(payload?.dynamic_columns) ? payload.dynamic_columns : []
    if (!dynamic.length) return base
    const seen = new Set(base.map((col) => col.id))
    return [...base, ...dynamic.filter((col) => col?.id && !seen.has(col.id))]
  }, [reportKey, payload])

  const rows = useMemo(() => {
    const list = Array.isArray(payload?.rows) ? payload.rows : []
    const q = search.trim().toLowerCase()
    let filtered = list
    if (q) {
      filtered = list.filter((row) => columns.some((col) => (
        String(row[col.id] ?? '').toLowerCase().includes(q)
      )))
    }
    if (!sortKey) return filtered
    const sorted = [...filtered].sort((a, b) => {
      const left = String(a[sortKey] ?? '')
      const right = String(b[sortKey] ?? '')
      return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
    })
    return sortDir === 'desc' ? sorted.reverse() : sorted
  }, [payload, search, columns, sortKey, sortDir])

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const goConfigure = (filters = draftFilters, { replace = false } = {}) => {
    const next = {
      step: 'configure',
      f: encodePrebuiltFilters(filters),
    }
    setSearchParams(next, { replace })
  }

  const goPreview = (filters) => {
    setSearchParams({
      step: 'preview',
      f: encodePrebuiltFilters(filters),
    })
  }

  const onGenerateReport = () => {
    const validationError = validatePrebuiltFilters(reportMeta, draftFilters)
    if (validationError) {
      setConfigError(validationError)
      return
    }
    setConfigError('')
    goPreview(draftFilters)
  }

  const onCancelConfigure = () => {
    if (org?.slug) {
      const closed = (() => {
        try {
          window.close()
          return true
        } catch {
          return false
        }
      })()
      if (!closed || !window.closed) {
        navigate(orgPath(org.slug, 'reports/ready'))
      }
    }
  }

  const onExport = async (kind) => {
    setBusy(kind)
    setError('')
    setSuccess('')
    try {
      const body = buildPrebuiltExportBody(urlFilters, columns.map((col) => col.id))
      const file = kind === 'xlsx'
        ? await downloadReportXlsx(reportKey, body)
        : await downloadReportPdf(reportKey, body)
      downloadBlobFile({
        blob: file.blob,
        filename: file.filename || (kind === 'xlsx' ? 'report.xlsx' : 'report.pdf'),
      })
      if (canGenerateReady) {
        await generateReadyReport(reportKey, body)
        setSuccess('Export downloaded and saved to Generated Files.')
      }
    } catch (err) {
      setError(err.message || `Failed to export ${kind.toUpperCase()}`)
    } finally {
      setBusy('')
    }
  }

  const includeSummary = urlFilters.include_summary !== false
  const charts = payload?.charts || {}
  const kpis = Array.isArray(payload?.kpis) ? payload.kpis : []

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  if (!isPrebuiltReportKey(reportKey)) return null

  return (
    <div className="company-page wo-page prebuilt-preview prebuilt-gen">
      <header className="prebuilt-gen__top">
        <div className="prebuilt-gen__top-copy">
          <h1 className="wo-page__title">{title}</h1>
          <p className="wo-page__subtitle">
            {step === 'preview' ? periodLabel : 'Generate and view report'}
          </p>
        </div>
        <Stepper step={step} />
      </header>

      {step === 'configure' ? (
        <div className="wo-page__content prebuilt-gen__configure">
          {optionsLoading ? (
            <div className="company-loading">Loading filters…</div>
          ) : (
            <>
              {configError || error ? (
                <div className="wo-alert wo-alert--error" role="alert">{configError || error}</div>
              ) : null}

              <section className="company-panel prebuilt-gen__filters-panel">
                <div className="prebuilt-gen__section-head">
                  <h2>Report Filters</h2>
                  <p>Only filters relevant to this report are shown.</p>
                </div>
                <PrebuiltReportFiltersForm
                  report={reportMeta}
                  filters={draftFilters}
                  filterOptions={filterOptions}
                  onChange={setDraftFilters}
                  showSummaryToggle={false}
                  className="prebuilt-filters-form--top"
                />
              </section>

              <aside className="prebuilt-gen__side">
                <section className="company-panel prebuilt-gen__output-panel">
                  <div className="prebuilt-gen__output-main">
                    <div className="prebuilt-gen__report-card">
                      <span className="prebuilt-gen__report-icon" aria-hidden>
                        <NavIcon name={reportMeta?.categoryId === 'support-tickets' ? 'headset' : 'document'} />
                      </span>
                      <div>
                        <h2>{title}</h2>
                        <p>{reportMeta?.description || 'Configure filters and generate this report.'}</p>
                      </div>
                    </div>

                    <label className="prebuilt-generate-modal__check prebuilt-gen__summary-check">
                      <input
                        type="checkbox"
                        checked={draftFilters.include_summary !== false}
                        onChange={(e) => setDraftFilters((prev) => ({
                          ...prev,
                          include_summary: e.target.checked,
                        }))}
                      />
                      <span>Include Summary (KPIs & Charts)</span>
                    </label>

                    <div className="prebuilt-gen__output-list">
                      <strong>Report will show:</strong>
                      <ul>
                        {outputItems.map((item) => (
                          <li key={item.key}>{item.label}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>

                <footer className="prebuilt-gen__footer">
                  <button type="button" className="company-btn company-btn--secondary" onClick={onCancelConfigure}>
                    Cancel
                  </button>
                  <button type="button" className="company-btn company-btn--primary" onClick={onGenerateReport}>
                    Generate Report →
                  </button>
                </footer>
              </aside>
            </>
          )}
        </div>
      ) : (
        <div className="wo-page__content prebuilt-preview__content">
          <div className="prebuilt-preview__actions">
            <button
              type="button"
              className="company-btn company-btn--secondary"
              onClick={() => goConfigure(urlFilters)}
            >
              ← Back
            </button>
            <button
              type="button"
              className="company-btn company-btn--secondary"
              onClick={() => goConfigure(emptyPrebuiltFilters(undefined, reportMeta))}
            >
              Generate New
            </button>
            <button
              type="button"
              className="company-btn company-btn--secondary"
              onClick={() => goConfigure(urlFilters)}
            >
              Change Filters
            </button>
            {canSchedule ? (
              <button
                type="button"
                className="company-btn company-btn--secondary"
                disabled={Boolean(busy) || loading}
                onClick={() => setShowSchedule(true)}
              >
                Schedule
              </button>
            ) : null}
            <button
              type="button"
              className="company-btn company-btn--secondary"
              disabled={Boolean(busy) || loading || !payload}
              onClick={() => onExport('pdf')}
            >
              {busy === 'pdf' ? 'Exporting…' : 'Export PDF'}
            </button>
            <button
              type="button"
              className="company-btn company-btn--primary"
              disabled={Boolean(busy) || loading || !payload}
              onClick={() => onExport('xlsx')}
            >
              {busy === 'xlsx' ? 'Exporting…' : 'Export Excel'}
            </button>
          </div>

          <div className="prebuilt-gen__applied">
            <div>
              <strong>Applied Filters:</strong>
              {' '}
              {appliedSummary || 'None'}
            </div>
            <button
              type="button"
              className="prebuilt-gen__change-link"
              onClick={() => goConfigure(urlFilters)}
            >
              Change Filters
            </button>
          </div>

          {error ? <div className="wo-alert wo-alert--error" role="alert">{error}</div> : null}
          {success ? <div className="wo-alert wo-alert--success" role="status">{success}</div> : null}

          {loading ? (
            <div className="company-loading">Loading report…</div>
          ) : !payload ? (
            !error ? (
              <div className="report-ready-page__empty">
                <h2>No report data</h2>
                <p>Try generating the report again with a different date range or filters.</p>
              </div>
            ) : null
          ) : (
            <>
              {includeSummary ? (
                <section className="prebuilt-preview__kpis">
                  {kpis.map((kpi) => (
                    <div key={kpi.key} className="prebuilt-preview__kpi">
                      <span>{kpi.label}</span>
                      <strong>{kpi.display != null ? kpi.display : kpi.value}</strong>
                    </div>
                  ))}
                </section>
              ) : null}

              {includeSummary ? (
                <section className="prebuilt-preview__charts">
                  {renderPrebuiltCharts(reportKey, charts)}
                </section>
              ) : null}

              {Array.isArray(payload?.notes) && payload.notes.length ? (
                <div className="wo-alert wo-alert--info" role="note">
                  {payload.notes.map((note) => <div key={note}>{note}</div>)}
                </div>
              ) : null}

              <section className="company-panel prebuilt-preview__table-panel">
                <div className="prebuilt-preview__table-head">
                  <h2>Details ({rows.length}{payload?.truncated ? '+' : ''})</h2>
                  <input
                    type="search"
                    placeholder="Search…"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value)
                      setPage(1)
                    }}
                  />
                </div>
                {!rows.length ? (
                  <div className="report-ready-page__empty">
                    <h2>No records found</h2>
                    <p>Try adjusting the date range or filters.</p>
                  </div>
                ) : (
                  <>
                    <div className="report-ready-page__table-wrap">
                      <table className="company-table report-ready-page__table prebuilt-preview__table">
                        <thead>
                          <tr>
                            {columns.map((col) => (
                              <th key={col.id}>
                                <button type="button" className="prebuilt-preview__sort" onClick={() => toggleSort(col.id)}>
                                  {col.label}
                                  {sortKey === col.id ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                                </button>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pageRows.map((row) => (
                            <tr key={row.id || row.wo_number || row.request_number || row.ticket_number}>
                              {columns.map((col) => {
                                const value = row[col.id] ?? '—'
                                if (col.id === 'wo_number' && row.id && org?.slug) {
                                  return (
                                    <td key={col.id}>
                                      <Link to={orgPath(org.slug, `work-orders/manual/${row.id}/edit`)}>
                                        {value}
                                      </Link>
                                    </td>
                                  )
                                }
                                if (
                                  (col.id === 'name' || col.id === 'asset_name')
                                  && (row.id || row.equipment_id)
                                  && org?.slug
                                  && (reportKey === 'asset-register' || reportKey.startsWith('asset-'))
                                ) {
                                  const equipmentId = reportKey === 'asset-register' ? row.id : row.equipment_id
                                  if (!equipmentId) return <td key={col.id}>{value}</td>
                                  return (
                                    <td key={col.id}>
                                      <Link to={orgPath(org.slug, `scan/equipment/${equipmentId}`)}>
                                        {value}
                                      </Link>
                                    </td>
                                  )
                                }
                                return <td key={col.id}>{value}</td>
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="prebuilt-preview__pager">
                      <span>
                        Showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, rows.length)} of {rows.length}
                        {payload?.truncated ? ' (truncated)' : ''}
                      </span>
                      <div className="prebuilt-preview__pager-btns">
                        <button
                          type="button"
                          className="company-btn company-btn--secondary company-btn--compact"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          Prev
                        </button>
                        <span>{page} / {pageCount}</span>
                        <button
                          type="button"
                          className="company-btn company-btn--secondary company-btn--compact"
                          disabled={page >= pageCount}
                          onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {showSchedule ? (
        <ReportScheduleModal
          reportKey={reportKey}
          title={title}
          customReports={customReports}
          builderPath={org?.slug ? orgPath(org.slug, 'reports') : ''}
          onClose={() => setShowSchedule(false)}
        />
      ) : null}
    </div>
  )
}
