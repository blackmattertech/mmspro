import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PageBreadcrumbs from '../../../components/shared/PageBreadcrumbs'
import NavIcon from '../../../components/layout/NavIcon'
import { useOrg } from '../../../hooks/useOrg'
import { usePermissions } from '../../../hooks/usePermissions'
import { orgPath } from '../../../config/navigation'
import {
  deleteReadyReport,
  downloadReadyReportFile,
  listReadyReports,
} from '../../../lib/api-reports'
import { formatDisplayDate, formatDisplayDateTime } from '../../../lib/displayDate'
import { REPORT_TITLES } from '../../../lib/reportColumns'
import {
  PREBUILT_CATEGORIES,
  emptyPrebuiltFilters,
  listPrebuiltReports,
} from '../../../lib/prebuiltReportCatalog'
import {
  encodePrebuiltFilters,
  openPrebuiltReportWindow,
} from '../../../lib/prebuiltReportWorkflow'
import '../../../components/company/CompanyShared.css'
import '../../../components/workorders/WorkOrdersPage.css'
import '../../../components/reports/ReportsLayout.css'
import './ReportReadyPage.css'

const DEFAULT_EXPANDED = new Set(['work-requests', 'work-orders', 'preventive-maintenance'])

function reportTypeLabel(key) {
  return REPORT_TITLES[key] || key || 'Report'
}

function periodLabel(row) {
  if (!row?.date_from && !row?.date_to) return '—'
  if (row.date_from && row.date_to) {
    return `${formatDisplayDate(row.date_from)} – ${formatDisplayDate(row.date_to)}`
  }
  return formatDisplayDate(row.date_from || row.date_to)
}

function GeneratedFilesTab({ org }) {
  const { canDelete } = usePermissions()
  const canDeleteAnyReady = canDelete('reports_ready')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await listReadyReports()
      setRows(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Failed to load ready reports')
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const onDownload = async (row, format) => {
    setBusyId(`${row.id}:${format}`)
    setError('')
    try {
      await downloadReadyReportFile(row.id, format)
    } catch (err) {
      setError(err.message || `Failed to download ${format.toUpperCase()}`)
    } finally {
      setBusyId(null)
    }
  }

  const onDelete = async (row) => {
    if (!window.confirm(`Delete ready report “${row.name}”?`)) return
    setBusyId(`${row.id}:delete`)
    setError('')
    try {
      await deleteReadyReport(row.id)
      setRows((prev) => prev.filter((item) => item.id !== row.id))
    } catch (err) {
      setError(err.message || 'Failed to delete ready report')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <div className="company-loading">Loading generated files…</div>

  return (
    <div className="report-ready-page__generated">
      {error ? <div className="wo-alert wo-alert--error" role="alert">{error}</div> : null}
      {!rows.length ? (
        <div className="company-panel report-ready-page__empty">
          <h2>No generated files yet</h2>
          <p>Generate a prebuilt report or use Report Builder Generate to store PDF/Excel here.</p>
          {org?.slug ? (
            <Link className="company-btn company-btn--secondary" to={orgPath(org.slug, 'reports')}>
              Open Report Builder
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="company-panel report-ready-page__table-wrap">
          <table className="company-table report-ready-page__table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Period</th>
                <th>Generated</th>
                <th>By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const canDeleteRow = canDeleteAnyReady || row.can_delete
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="report-ready-page__name">
                        <span title={row.name}>{row.name}</span>
                        {row.truncated ? (
                          <span className="report-ready-page__badge">Truncated</span>
                        ) : null}
                      </div>
                    </td>
                    <td>{reportTypeLabel(row.report_key)}</td>
                    <td>{periodLabel(row)}</td>
                    <td>{formatDisplayDateTime(row.created_at)}</td>
                    <td>{row.created_by_name || '—'}</td>
                    <td>
                      <div className="report-ready-page__actions">
                        <button
                          type="button"
                          className="company-btn company-btn--secondary company-btn--compact"
                          disabled={busyId === `${row.id}:pdf`}
                          onClick={() => onDownload(row, 'pdf')}
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          className="company-btn company-btn--secondary company-btn--compact"
                          disabled={busyId === `${row.id}:xlsx`}
                          onClick={() => onDownload(row, 'xlsx')}
                        >
                          Excel
                        </button>
                        {canDeleteRow ? (
                          <button
                            type="button"
                            className="company-btn company-btn--danger company-btn--compact"
                            disabled={busyId === `${row.id}:delete`}
                            onClick={() => onDelete(row)}
                          >
                            Delete
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function ReportReadyPage() {
  const { org } = useOrg()
  const navigate = useNavigate()
  const [tab, setTab] = useState('prebuilt')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [expanded, setExpanded] = useState(() => new Set(DEFAULT_EXPANDED))
  const [blockedPath, setBlockedPath] = useState('')

  const allReports = useMemo(() => listPrebuiltReports(), [])
  const totalReports = allReports.length
  const activeCategories = PREBUILT_CATEGORIES.length

  const visibleCategories = useMemo(() => {
    const q = search.trim().toLowerCase()
    return PREBUILT_CATEGORIES
      .filter((category) => categoryFilter === 'all' || category.id === categoryFilter)
      .map((category) => {
        const reports = category.reports.filter((report) => {
          if (!q) return true
          return `${report.name} ${report.description}`.toLowerCase().includes(q)
        })
        return { ...category, reports }
      })
      .filter((category) => category.reports.length > 0)
  }, [search, categoryFilter])

  useEffect(() => {
    if (categoryFilter === 'all') return
    setExpanded((prev) => {
      if (prev.has(categoryFilter)) return prev
      const next = new Set(prev)
      next.add(categoryFilter)
      return next
    })
  }, [categoryFilter])

  const toggleCategory = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openReportTab = (report, { step = 'configure', filters } = {}) => {
    if (!org?.slug) return
    const params = new URLSearchParams()
    params.set('step', step)
    if (filters) params.set('f', encodePrebuiltFilters(filters))
    const path = `${orgPath(org.slug, `reports/ready/${report.key}`)}?${params.toString()}`
    const opened = openPrebuiltReportWindow(path)
    if (!opened) setBlockedPath(path)
    else setBlockedPath('')
  }

  const openView = (report) => {
    openReportTab(report, {
      step: 'preview',
      filters: emptyPrebuiltFilters(undefined, report),
    })
  }

  const openGenerate = (report) => {
    openReportTab(report, {
      step: 'configure',
      filters: emptyPrebuiltFilters(undefined, report),
    })
  }

  return (
    <div className="company-page wo-page report-ready-page">
      <header className="wo-page__top">
        <div className="wo-page__intro">
          <PageBreadcrumbs
            items={[
              { label: 'Reports', to: org?.slug ? orgPath(org.slug, 'reports') : undefined },
              { label: 'Prebuilt Reports' },
            ]}
          />
          <h1 className="wo-page__title">Prebuilt Reports</h1>
          <p className="wo-page__subtitle">
            Ready-to-use reports for maintenance, assets, PM, tasks and more. Select a report, apply filters and generate instantly.
          </p>
        </div>
      </header>

      <div className="wo-page__content report-ready-page__content">
        <div className="report-ready-page__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'prebuilt'}
            className={`report-ready-page__tab${tab === 'prebuilt' ? ' is-active' : ''}`}
            onClick={() => setTab('prebuilt')}
          >
            <span className="report-ready-page__tab-icon" aria-hidden>
              <NavIcon name="document" />
            </span>
            Prebuilt Reports
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'generated'}
            className={`report-ready-page__tab${tab === 'generated' ? ' is-active' : ''}`}
            onClick={() => setTab('generated')}
          >
            <span className="report-ready-page__tab-icon" aria-hidden>
              <NavIcon name="list" />
            </span>
            Generated Files
          </button>
        </div>

        {tab === 'generated' ? (
          <GeneratedFilesTab org={org} />
        ) : (
          <>
            {blockedPath ? (
              <div className="wo-alert wo-alert--error" role="alert">
                Pop-up blocked. Allow pop-ups for this site, or{' '}
                <button
                  type="button"
                  className="report-ready-page__view-link"
                  onClick={() => {
                    navigate(blockedPath)
                    setBlockedPath('')
                  }}
                >
                  open the report here
                </button>
                .
              </div>
            ) : null}

            <div className="report-ready-page__kpi-grid">
              <div className="report-ready-page__kpi">
                <span className="report-ready-page__kpi-label">Total Reports</span>
                <strong>{totalReports}</strong>
              </div>
              <div className="report-ready-page__kpi">
                <span className="report-ready-page__kpi-label">Active Categories</span>
                <strong>{activeCategories}</strong>
              </div>
            </div>

            <div className="report-ready-page__toolbar">
              <input
                type="search"
                className="report-ready-page__search"
                placeholder="Search reports..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="report-ready-page__chips">
                <button
                  type="button"
                  className={`report-ready-page__chip${categoryFilter === 'all' ? ' is-active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                >
                  All Reports
                </button>
                {PREBUILT_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className={`report-ready-page__chip${categoryFilter === category.id ? ' is-active' : ''}`}
                    onClick={() => setCategoryFilter(category.id)}
                  >
                    {category.title}
                  </button>
                ))}
              </div>
            </div>

            <div className="report-ready-page__categories">
              {visibleCategories.map((category) => {
                const open = expanded.has(category.id)
                return (
                  <section key={category.id} className="report-ready-page__category company-panel">
                    <button
                      type="button"
                      className="report-ready-page__category-head"
                      onClick={() => toggleCategory(category.id)}
                      aria-expanded={open}
                    >
                      <div className="report-ready-page__category-title">
                        <span className="report-ready-page__category-icon" aria-hidden>
                          <NavIcon name={category.icon || 'document'} />
                        </span>
                        <div>
                          <h2>{category.title} ({category.reports.length})</h2>
                          <p>{category.description}</p>
                        </div>
                      </div>
                      <span className="report-ready-page__chevron" aria-hidden>{open ? '▴' : '▾'}</span>
                    </button>
                    {open ? (
                      <div className="report-ready-page__table-wrap">
                        <table className="company-table report-ready-page__table">
                          <thead>
                            <tr>
                              <th>Report Name</th>
                              <th>Description</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {category.reports.map((report) => (
                              <tr key={report.key}>
                                <td>
                                  <strong>{report.name}</strong>
                                </td>
                                <td>{report.description}</td>
                                <td>
                                  <div className="report-ready-page__actions">
                                    <button
                                      type="button"
                                      className="report-ready-page__view-link"
                                      onClick={() => openView(report)}
                                    >
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      className="company-btn company-btn--primary company-btn--compact"
                                      onClick={() => openGenerate(report)}
                                    >
                                      Generate
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </section>
                )
              })}
              {!visibleCategories.length ? (
                <div className="company-panel report-ready-page__empty">
                  <h2>No matching reports</h2>
                  <p>Try a different search or category filter.</p>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

    </div>
  )
}
