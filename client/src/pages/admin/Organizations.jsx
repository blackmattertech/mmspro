import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAdminOrganizations } from '../../hooks/useAdminOrganizations'
import CreateOrgModal from '../../components/admin/CreateOrgModal'
import EditOrgDetailsModal from '../../components/admin/EditOrgDetailsModal'
import DeleteOrgModal from '../../components/admin/DeleteOrgModal'
import OrgLimitsModal from '../../components/admin/OrgLimitsModal'
import GooToggle from '../../components/ui/GooToggle'
import EditIcon from '../../components/ui/EditIcon'
import TrashIcon from '../../components/ui/TrashIcon'
import SettingsIcon from '../../components/ui/SettingsIcon'
import TablePagination from '../../components/shared/TablePagination'
import TableFilterToolbar from '../../components/shared/TableFilterToolbar'
import TableColumnPicker from '../../components/shared/TableColumnPicker'
import { DynamicPickerCells, DynamicPickerHeaders } from '../../components/shared/DynamicPickerCells'
import { formatDisplayDate } from '../../lib/displayDate'
import { ExportCsvButton, TableColumnHead } from '../../components/shared/ListTableChrome'
import { useTableColumnPrefs } from '../../hooks/useTableColumnPrefs'
import { downloadClientExcel } from '../../lib/clientExcel'
import { uniqueNameOptions, selectFilterField, ACTIVE_STATUS_FILTER } from '../../lib/tableFilters'
import { useTablePagination } from '../../hooks/useTablePagination'
import { LIMIT_ITEMS, formatUsage, isAtOrOverLimit } from '../../lib/orgLimits'
import '../../components/company/CompanyShared.css'
import '../../components/shared/TableFilterToolbar.css'
import '../../components/admin/OrgLimitsModal.css'
import './AdminPage.css'
import './Organizations.css'

const OrgConfigureModal = lazy(() => import('../../components/admin/OrgConfigureModal'))


const ORG_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'name', label: 'Name A–Z' },
]

const KPI_CARDS = [
  { key: 'total', label: 'Total Organizations', icon: 'grid', tone: 'purple' },
  { key: 'active', label: 'Active Organizations', icon: 'check', tone: 'green' },
  { key: 'locations', label: 'Total Locations', icon: 'location', tone: 'blue' },
  { key: 'employees', label: 'Total Employees', icon: 'people', tone: 'orange' },
  { key: 'logins', label: 'Total Logins', icon: 'shield', tone: 'red' },
]

function KpiIcon({ name }) {
  if (name === 'grid') {
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
        <rect x="10" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
        <rect x="2" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
        <rect x="10" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    )
  }
  if (name === 'check') {
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.4" />
        <path d="M6 9L8 11L12 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (name === 'location') {
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M9 9.5C10.1046 9.5 11 8.60457 11 7.5C11 6.39543 10.1046 5.5 9 5.5C7.89543 5.5 7 6.39543 7 7.5C7 8.60457 7.89543 9.5 9 9.5Z" stroke="currentColor" strokeWidth="1.4" />
        <path d="M9 15.5C12 12.5 14 10.3954 14 7.5C14 4.46243 11.7614 2 9 2C6.23858 2 4 4.46243 4 7.5C4 10.3954 6 12.5 9 15.5Z" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    )
  }
  if (name === 'people') {
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="7" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.4" />
        <path d="M2.5 15C2.5 12.2386 4.46243 10 7 10C9.53757 10 11.5 12.2386 11.5 15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M12.5 6.5C13.6046 6.5 14.5 5.60457 14.5 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M15.5 15C15.5 12.7909 14.2091 11 12.5 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M9 2.5L14 4.75V8.75C14 12.25 11.75 14.75 9 15.75C6.25 14.75 4 12.25 4 8.75V4.75L9 2.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M7 9L8.25 10.25L11 7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function UsageIcon({ type }) {
  if (type === 'locations') {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M7 7.25C7.9665 7.25 8.75 6.4665 8.75 5.5C8.75 4.5335 7.9665 3.75 7 3.75C6.0335 3.75 5.25 4.5335 5.25 5.5C5.25 6.4665 6.0335 7.25 7 7.25Z" stroke="currentColor" strokeWidth="1.2" />
        <path d="M7 12.25C9.33333 9.58333 11.5 7.41667 11.5 5.5C11.5 3.01472 9.48528 1 7 1C4.51472 1 2.5 3.01472 2.5 5.5C2.5 7.41667 4.66667 9.58333 7 12.25Z" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    )
  }
  if (type === 'departments') {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M2 12V4.5L7 2L12 4.5V12H2Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M5.5 12V8.5H8.5V12" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    )
  }
  if (type === 'employees') {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="4.5" r="2.25" stroke="currentColor" strokeWidth="1.2" />
        <path d="M3 12C3 9.5 4.8 8 7 8C9.2 8 11 9.5 11 12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 1.75L10.5 3.25V6.25C10.5 8.75 8.75 10.5 7 11.25C5.25 10.5 3.5 8.75 3.5 6.25V3.25L7 1.75Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

function OrgLogo({ org }) {
  const letter = (org.name?.[0] || 'O').toUpperCase()

  if (org.logo_signed_url) {
    return (
      <img src={org.logo_signed_url} alt="" className="admin-org__logo" />
    )
  }

  return (
    <span className="admin-org__logo admin-org__logo--fallback">{letter}</span>
  )
}

function LimitsSummary({ org, onManage, disabled }) {
  return (
    <div className="admin-org__limits">
      <div className="admin-org__limits-row">
        {LIMIT_ITEMS.map((item) => {
          const usage = org.usage?.[item.usageKey] ?? 0
          const limit = org[item.key]
          const warn = isAtOrOverLimit(usage, limit)
          return (
            <span
              key={item.key}
              className={`admin-org__limit-item${warn ? ' admin-org__limit-item--warn' : ''}`}
              title={item.label}
            >
              <UsageIcon type={item.usageKey} />
              <span>{formatUsage(usage, limit)}</span>
            </span>
          )
        })}
      </div>
      <button
        type="button"
        className="admin-org__limits-btn"
        onClick={onManage}
        disabled={disabled}
      >
        Manage limits
      </button>
    </div>
  )
}

function OrgActionButton({ label, onClick, children }) {
  return (
    <div className="admin-org-configure">
      <button
        type="button"
        className="admin-org-configure__btn"
        aria-label={label}
        onClick={onClick}
      >
        {children}
        <span className="admin-org-configure__tooltip" role="tooltip">{label}</span>
      </button>
    </div>
  )
}

function computeStats(organizations) {
  const totals = organizations.reduce(
    (acc, org) => {
      acc.locations += org.usage?.locations ?? 0
      acc.employees += org.usage?.employees ?? 0
      acc.logins += org.usage?.logins ?? 0
      return acc
    },
    { locations: 0, employees: 0, logins: 0 },
  )

  return {
    total: organizations.length,
    active: organizations.filter((org) => org.is_active !== false).length,
    locations: `${totals.locations} / ∞`,
    employees: `${totals.employees} / ∞`,
    logins: `${totals.logins} / ∞`,
  }
}

const ORG_COLUMNS = [
  { id: 'name', label: 'Organization' },
  { id: 'plan', label: 'Plan' },
  { id: 'usage', label: 'Usage / Limits' },
  { id: 'created', label: 'Created' },
  { id: 'enabled', label: 'Enabled' },
  { id: 'id', label: 'Organization ID', defaultVisible: false },
  { id: 'slug', label: 'Slug', defaultVisible: false },
  { id: 'email', label: 'Email', defaultVisible: false },
  { id: 'phone', label: 'Phone', defaultVisible: false },
  { id: 'city', label: 'City', defaultVisible: false },
  { id: 'state', label: 'State', defaultVisible: false },
  { id: 'country', label: 'Country', defaultVisible: false },
  { id: 'actions', label: 'Actions', locked: true },
]

function orgFieldValue(org, key) {
  if (key === 'name') return org.name
  if (key === 'plan') return org.plan
  if (key === 'created') return org.created_at
  if (key === 'enabled' || key === 'status') return org.is_active === false ? 'inactive' : 'active'
  if (key === 'id') return org.id
  if (key === 'slug') return org.slug
  if (key === 'email') return org.email
  if (key === 'phone') return org.phone
  if (key === 'city') return org.city
  if (key === 'state') return org.state
  if (key === 'country') return org.country
  return ''
}

function filterAndSort(organizations, { search, filterField, filterValue, sortBy, columnFilters = {}, headerSort = null }) {
  let rows = [...organizations]
  const query = search.trim().toLowerCase()

  if (query) {
    rows = rows.filter((org) => {
      const haystack = [org.name, org.slug, org.id, org.plan, org.email, org.city, org.country]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })
  }

  const fieldQuery = String(filterValue || '').trim().toLowerCase()
  if (filterField && fieldQuery) {
    const getters = {
      name: (org) => org.name,
      slug: (org) => org.slug,
      plan: (org) => org.plan,
      status: (org) => (org.is_active === false ? 'inactive' : 'active'),
    }
    const getter = getters[filterField]
    if (getter) {
      rows = rows.filter((org) => String(getter(org) || '').toLowerCase().includes(fieldQuery))
    }
  }

  for (const [key, raw] of Object.entries(columnFilters)) {
    const text = String(raw || '').trim().toLowerCase()
    if (!text) continue
    rows = rows.filter((org) => String(orgFieldValue(org, key) || '').toLowerCase().includes(text))
  }

  if (headerSort?.id) {
    rows.sort((a, b) => {
      const left = String(orgFieldValue(a, headerSort.id) || '')
      const right = String(orgFieldValue(b, headerSort.id) || '')
      const compared = left.localeCompare(right)
      return headerSort.dir === 'desc' ? -compared : compared
    })
    return rows
  }

  rows.sort((a, b) => {
    if (sortBy === 'oldest') {
      return new Date(a.created_at) - new Date(b.created_at)
    }
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name)
    }
    return new Date(b.created_at) - new Date(a.created_at)
  })

  return rows
}

export default function Organizations() {
  const [params, setParams] = useSearchParams()
  const [showModal, setShowModal] = useState(() => params.get('new') === '1')
  const [limitsOrg, setLimitsOrg] = useState(null)
  const [editOrg, setEditOrg] = useState(null)
  const [deleteOrgTarget, setDeleteOrgTarget] = useState(null)
  const [configureOrg, setConfigureOrg] = useState(null)
  const [success, setSuccess] = useState(null)
  const [search, setSearch] = useState('')
  const [columnFilters, setColumnFilters] = useState({})
  const [headerSort, setHeaderSort] = useState(null)
  const [sortBy, setSortBy] = useState('newest')
  const [togglingId, setTogglingId] = useState(null)

  useEffect(() => {
    if (params.get('new') !== '1') return
    setShowModal(true)
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
  }, [params, setParams])

  const {
    organizations,
    loading,
    error,
    saving,
    createOrg,
    toggleOrgStatus,
    updateOrgLimits,
    updateOrgDetails,
    deleteOrg,
    patchOrg,
  } = useAdminOrganizations()

  const stats = useMemo(() => computeStats(organizations), [organizations])

  const filtered = useMemo(
    () => filterAndSort(organizations, { search, sortBy, columnFilters, headerSort }),
    [organizations, search, sortBy, columnFilters, headerSort],
  )
  const orgFilterFields = useMemo(() => ([
    selectFilterField('name', 'Name', uniqueNameOptions(organizations), 'All names'),
    selectFilterField('slug', 'Slug', uniqueNameOptions(organizations, (row) => row.slug), 'All slugs'),
    selectFilterField('plan', 'Plan', uniqueNameOptions(organizations, (row) => row.plan), 'All plans'),
    ACTIVE_STATUS_FILTER,
  ]), [organizations])

  const {
    visibleColumnIds,
    columnOrder,
    columnDefs: orgPickerColumns,
    toggleColumn,
    resetColumns,
    reorderColumns,
    moveColumn,
    saveColumns,
    makeDefaultColumns,
    makingDefault,
  } = useTableColumnPrefs('admin-organizations', ORG_COLUMNS)

  const paginationResetKey = `${search}|${JSON.stringify(columnFilters)}|${sortBy}`
  const pagination = useTablePagination(filtered.length, { resetKey: paginationResetKey })
  const pageRows = pagination.paginate(filtered)

  const handleToggle = async (org, isActive) => {
    setTogglingId(org.id)
    try {
      await toggleOrgStatus(org.id, isActive)
    } catch {
      // error shown via hook state
    } finally {
      setTogglingId(null)
    }
  }

  const kpiValues = {
    total: stats.total,
    active: stats.active,
    locations: stats.locations,
    employees: stats.employees,
    logins: stats.logins,
  }

  return (
    <div className="admin-page">
      <header className="admin-page__header">
        <div>
          <h1 className="admin-page__title">Organizations</h1>
          <p className="admin-page__subtitle">Create and manage tenant organizations</p>
        </div>
        <button
          type="button"
          className="admin-page__create-btn"
          onClick={() => setShowModal(true)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Create Organization
        </button>
      </header>

      <div className="admin-page__content">
        {error && <div className="admin-alert">{error}</div>}
        {success && (
          <div className="admin-alert admin-alert--success">{success}</div>
        )}

        <div className="admin-org-kpi-grid">
          {KPI_CARDS.map((card) => (
            <div key={card.key} className="admin-org-kpi">
              <span className={`admin-org-kpi__icon admin-org-kpi__icon--${card.tone}`}>
                <KpiIcon name={card.icon} />
              </span>
              <div>
                <span className="admin-org-kpi__label">{card.label}</span>
                <span className="admin-org-kpi__value">{kpiValues[card.key]}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="admin-card admin-org-card">
          <div className="admin-org-toolbar">
            <TableFilterToolbar
              search={{
                value: search,
                onChange: (value) => {
                  setSearch(value)
                  pagination.setPage(1)
                },
                placeholder: 'Search organizations...',
                ariaLabel: 'Search organizations',
              }}
              filter={{
                fields: orgFilterFields,
                values: columnFilters,
                onChange: (next) => {
                  setColumnFilters(next)
                  pagination.setPage(1)
                },
              }}
              sort={{ value: sortBy, onChange: setSortBy, options: ORG_SORT_OPTIONS }}
              actions={(
                <ExportCsvButton
                  onClick={() => downloadClientExcel('organizations.xlsx', filtered, [
                    { label: 'Organization', value: (row) => row.name },
                    { label: 'Organization ID', value: (row) => row.id },
                    { label: 'Plan', value: (row) => row.plan },
                    { label: 'Locations', value: (row) => row.usage?.locations ?? '' },
                    { label: 'Employees', value: (row) => row.usage?.employees ?? '' },
                    { label: 'Logins', value: (row) => row.usage?.logins ?? '' },
                    { label: 'Created', value: (row) => row.created_at },
                    { label: 'Enabled', value: (row) => (row.is_active === false ? 'Inactive' : 'Active') },
                    { label: 'Slug', value: (row) => row.slug },
                    { label: 'Email', value: (row) => row.email },
                    { label: 'Phone', value: (row) => row.phone },
                    { label: 'City', value: (row) => row.city },
                    { label: 'State', value: (row) => row.state },
                    { label: 'Country', value: (row) => row.country },
                  ])}
                />
              )}
              columnPicker={(
                <TableColumnPicker
                  columnDefs={orgPickerColumns}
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
          </div>

          {loading ? (
            <div className="admin-loading">Loading organizations...</div>
          ) : (
            <>
              <div className="admin-table-wrap">
                <table className="admin-table admin-org-table">
                  <thead>
                    <tr>
                      {visibleColumnIds.includes('name') && (
                        <TableColumnHead columnId="name" label="Organization" sort={headerSort} onSort={setHeaderSort} filterValue={columnFilters.name || ''} onFilter={(id, value) => setColumnFilters((prev) => ({ ...prev, [id]: value }))} />
                      )}
                      {visibleColumnIds.includes('plan') && (
                        <TableColumnHead columnId="plan" label="Plan" sort={headerSort} onSort={setHeaderSort} filterValue={columnFilters.plan || ''} onFilter={(id, value) => setColumnFilters((prev) => ({ ...prev, [id]: value }))} />
                      )}
                      {visibleColumnIds.includes('usage') && <th>Usage / Limits</th>}
                      {visibleColumnIds.includes('created') && (
                        <TableColumnHead columnId="created" label="Created" sort={headerSort} onSort={setHeaderSort} filterValue={columnFilters.created || ''} onFilter={(id, value) => setColumnFilters((prev) => ({ ...prev, [id]: value }))} />
                      )}
                      {visibleColumnIds.includes('enabled') && <th>Enabled</th>}
                      <DynamicPickerHeaders
                        visibleColumnIds={visibleColumnIds}
                        columnDefs={orgPickerColumns}
                        handledIds={['name', 'plan', 'usage', 'created', 'enabled', 'actions']}
                      />
                      {visibleColumnIds.includes('actions') && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {!pageRows.length ? (
                      <tr>
                        <td colSpan={visibleColumnIds.length || 1} className="admin-table__empty">
                          {organizations.length
                            ? 'No organizations match your search.'
                            : 'No organizations yet. Create your first organization to get started.'}
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((org) => (
                        <tr key={org.id}>
                          {visibleColumnIds.includes('name') && (
                          <td>
                            <div className="admin-org__cell">
                              <OrgLogo org={org} />
                              <div>
                                <div className="admin-table__name">{org.name}</div>
                                <div className="admin-table__slug">/{org.slug}</div>
                                {org.id && (
                                  <div className="admin-table__slug" title={org.id}>
                                    ID {org.id}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          )}
                          {visibleColumnIds.includes('plan') && (
                          <td>
                            <span className={`admin-plan-badge admin-plan-badge--${org.plan}`}>
                              {org.plan}
                            </span>
                          </td>
                          )}
                          {visibleColumnIds.includes('usage') && (
                          <td>
                            <LimitsSummary
                              org={org}
                              disabled={saving}
                              onManage={() => setLimitsOrg(org)}
                            />
                          </td>
                          )}
                          {visibleColumnIds.includes('created') && <td>{formatDisplayDate(org.created_at) || '—'}</td>}
                          {visibleColumnIds.includes('enabled') && (
                          <td>
                            <GooToggle
                              checked={org.is_active !== false}
                              disabled={togglingId === org.id || saving}
                              onChange={(checked) => handleToggle(org, checked)}
                              ariaLabel={`${org.is_active !== false ? 'Disable' : 'Enable'} ${org.name}`}
                            />
                          </td>
                          )}
                          <DynamicPickerCells
                            visibleColumnIds={visibleColumnIds}
                            columnDefs={orgPickerColumns}
                            row={org}
                            handledIds={['name', 'plan', 'usage', 'created', 'enabled', 'actions']}
                          />
                          {visibleColumnIds.includes('actions') && (
                          <td>
                            <div className="admin-org-actions">
                              <OrgActionButton label="Edit details" onClick={() => setEditOrg(org)}>
                                <EditIcon size={16} />
                              </OrgActionButton>
                              <OrgActionButton label="Configure" onClick={() => setConfigureOrg(org)}>
                                <SettingsIcon size={18} />
                              </OrgActionButton>
                              <OrgActionButton label="Delete company" onClick={() => setDeleteOrgTarget(org)}>
                                <TrashIcon size={16} />
                              </OrgActionButton>
                            </div>
                          </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <footer className="admin-org-footer">
                <TablePagination
                  className="admin-org-footer__pagination"
                  page={pagination.page}
                  totalPages={pagination.totalPages}
                  pageSize={pagination.pageSize}
                  pageSizeOptions={pagination.pageSizeOptions}
                  totalCount={filtered.length}
                  rangeStart={pagination.rangeStart}
                  rangeEnd={pagination.rangeEnd}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                />
              </footer>
            </>
          )}
        </div>
      </div>

      {showModal && (
        <CreateOrgModal
          onClose={() => setShowModal(false)}
          onSubmit={async (payload) => {
            const org = await createOrg(payload)
            setSuccess(
              org.email_sent
                ? `Organization "${org.name}" created. A password setup email was sent to ${org.owner_email}.`
                : `Organization "${org.name}" created for ${org.owner_email}, but the password setup email was not sent. Check Mailjet settings in server/.env and the server logs for the setup link.`
            )
            return org
          }}
          saving={saving}
        />
      )}

      {editOrg && (
        <EditOrgDetailsModal
          org={editOrg}
          onClose={() => setEditOrg(null)}
          onSubmit={async (id, payload) => {
            const updated = await updateOrgDetails(id, payload)
            if (updated.owner_login_changed) {
              setSuccess(
                updated.owner_email_sent
                  ? `Company details updated for "${updated.name}". Owner login is now ${updated.owner_email}, and a password setup email was sent.`
                  : `Company details updated for "${updated.name}". Owner login is now ${updated.owner_email}, but the password setup email was not sent. Check Mailjet settings.`
              )
            } else {
              setSuccess(`Company details updated for "${updated.name}".`)
            }
            return updated
          }}
          saving={saving}
        />
      )}

      {deleteOrgTarget && (
        <DeleteOrgModal
          org={deleteOrgTarget}
          onClose={() => setDeleteOrgTarget(null)}
          onSubmit={async (id, payload) => {
            const result = await deleteOrg(id, payload)
            setSuccess(`Organization "${result.organization?.name || deleteOrgTarget.name}" was permanently deleted.`)
            return result
          }}
          saving={saving}
        />
      )}

      {limitsOrg && (
        <OrgLimitsModal
          org={limitsOrg}
          onClose={() => setLimitsOrg(null)}
          onSubmit={async (id, payload) => {
            const updated = await updateOrgLimits(id, payload)
            setSuccess(`Limits updated for "${updated.name}".`)
            setLimitsOrg(null)
          }}
          saving={saving}
        />
      )}

      {configureOrg && (
        <Suspense fallback={null}>
          <OrgConfigureModal
            org={configureOrg}
            onClose={() => setConfigureOrg(null)}
            onOrgUpdated={(updated) => {
              patchOrg(updated)
              setConfigureOrg(updated)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
