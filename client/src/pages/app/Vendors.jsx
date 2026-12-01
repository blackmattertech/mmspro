import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useOrg } from '../../hooks/useOrg'
import { usePermissions } from '../../hooks/usePermissions'
import { useVendors } from '../../hooks/useVendors'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import VendorModal from '../../components/vendors/VendorModal'
import EditIcon from '../../components/ui/EditIcon'
import TrashIcon from '../../components/ui/TrashIcon'
import DuplicateRowButton from '../../components/ui/DuplicateRowButton'
import { createMasterClone, prepareMasterCloneCreate } from '../../lib/masterClone'
import TablePagination from '../../components/shared/TablePagination'
import TableEmptyRow from '../../components/shared/TableEmptyRow'
import TableColumnPicker from '../../components/shared/TableColumnPicker'
import TableFilterToolbar from '../../components/shared/TableFilterToolbar'
import { useTablePagination } from '../../hooks/useTablePagination'
import { useTableColumnPrefs } from '../../hooks/useTableColumnPrefs'
import { TABLE_SORT_OPTIONS, applyTableFilters, compactFilters, uniqueNameOptions, selectFilterField } from '../../lib/tableFilters'
import { stopTableRowClick, tableRowClickProps } from '../../lib/clickableTableRow'
import { orgPath } from '../../config/navigation'
import { columnHeaderLabel } from '../../lib/pickerFields'
import MastersBack from '../../components/company/MastersBack'
import { formatCityDisplay } from '../../lib/indiaLocations'
import { bulkUploadVendors, exportVendors, getVendorsTemplate } from '../../lib/api-vendors'
import { downloadBlobFile } from '../../lib/api'
import { invalidateReferenceCache } from '../../lib/referenceDataCache'
import {
  MasterBulkActions,
  MasterBulkResult,
  useMasterBulkUpload,
} from '../../components/company/MasterBulkUpload'
import { DataColumnHead, ExportCsvButton, updateColumnFilter } from '../../components/shared/ListTableChrome'
import '../../components/shared/ListTableChrome.css'
import '../../components/shared/TableColumnPicker.css'
import '../../components/shared/TableFilterToolbar.css'
import '../../components/workorders/WorkOrdersPage.css'
import '../../components/company/CompanyShared.css'
import '../../components/vendors/Vendors.css'
import { useConfirmDelete } from '../../hooks/useConfirmDelete'

const VENDOR_COLUMNS = [
  { id: 'vendor_code', label: 'Vendor ID' },
  { id: 'name', label: 'Name' },
  { id: 'contact_person', label: 'Contact Person' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'email', label: 'Email', defaultVisible: false },
  { id: 'city', label: 'City' },
  { id: 'state', label: 'State', defaultVisible: false },
  { id: 'pincode', label: 'Pincode', defaultVisible: false },
  { id: 'address_line1', label: 'Address Line 1', defaultVisible: false },
  { id: 'address_line2', label: 'Address Line 2', defaultVisible: false },
  { id: 'gstin', label: 'GSTIN' },
  { id: 'pan', label: 'PAN', defaultVisible: false },
  { id: 'bank_account_number', label: 'Bank A/c Number', defaultVisible: false },
  { id: 'bank_name', label: 'Bank Name', defaultVisible: false },
  { id: 'account_name', label: 'Account Name', defaultVisible: false },
  { id: 'ifsc_code', label: 'IFSC Code', defaultVisible: false },
  { id: 'branch', label: 'Branch', defaultVisible: false },
  { id: 'actions', label: 'Actions', locked: true },
]


function renderVendorCell(row, columnId) {
  switch (columnId) {
    case 'vendor_code':
      return <code className="company-code">{row.vendor_code}</code>
    case 'name':
      return row.name
    case 'contact_person':
      return row.contact_person || '—'
    case 'mobile':
      return row.mobile || '—'
    case 'email':
      return row.email || '—'
    case 'city':
      return formatCityDisplay(row.city, row.state) || '—'
    case 'state':
      return row.state || '—'
    case 'pincode':
      return row.pincode || '—'
    case 'address_line1':
      return row.address_line1 || '—'
    case 'address_line2':
      return row.address_line2 || '—'
    case 'gstin':
      return row.gstin || '—'
    case 'pan':
      return row.pan || '—'
    case 'bank_account_number':
      return row.bank_account_number || '—'
    case 'bank_name':
      return row.bank_name || '—'
    case 'account_name':
      return row.account_name || '—'
    case 'ifsc_code':
      return row.ifsc_code || '—'
    case 'branch':
      return row.branch || '—'
    default:
      return '—'
  }
}

export default function Vendors() {
  const { requestDelete, deleteModal } = useConfirmDelete()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { org } = useOrg()
  const { canCreate, canUpdate, canDelete } = usePermissions()
  const canAdd = canCreate('vendors')
  const canEdit = canUpdate('vendors')
  const canRemove = canDelete('vendors')
  const canManage = canAdd || canEdit || canRemove
  const [search, setSearch] = useState('')
  const [columnFilters, setColumnFilters] = useState({})
  const [sortBy, setSortBy] = useState('name_asc')
  const [exporting, setExporting] = useState(false)
  const debouncedSearch = useDebouncedValue(search.trim())
  const listFilters = useMemo(() => compactFilters(columnFilters), [columnFilters])
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [clone, setClone] = useState(null)
  const [listTotal, setListTotal] = useState(0)
  const filterResetKey = `${debouncedSearch}|${JSON.stringify(columnFilters)}|${sortBy}`
  const pagination = useTablePagination(listTotal, { resetKey: filterResetKey })

  const filters = useMemo(() => ({
    search: debouncedSearch || undefined,
    limit: pagination.pageSize,
    offset: pagination.offset,
    listFilters,
  }), [debouncedSearch, pagination.pageSize, pagination.offset, listFilters])
  const { items, total, loading, saving, error, create, update, remove, reload } = useVendors(filters)
  useEffect(() => { setListTotal(total) }, [total])
  const {
    bulkInputRef,
    bulkBusy,
    bulkProgress,
    bulkError,
    bulkResult,
    handleDownloadTemplate,
    handleBulkFile,
  } = useMasterBulkUpload({
    downloadTemplate: getVendorsTemplate,
    upload: bulkUploadVendors,
    onSuccess: async () => {
      invalidateReferenceCache('vendors')
      await reload({ silent: true, force: true })
    },
    defaultFilename: 'vendor-master-template.xlsx',
  })
  const vendorFilterFields = useMemo(() => ([
    selectFilterField('vendor_code', 'Vendor ID', uniqueNameOptions(items, (row) => row.vendor_code), 'All vendor IDs'),
    selectFilterField('name', 'Name', uniqueNameOptions(items), 'All names'),
    selectFilterField('contact_person', 'Contact Person', uniqueNameOptions(items, (row) => row.contact_person), 'All contacts'),
    selectFilterField('mobile', 'Mobile', uniqueNameOptions(items, (row) => row.mobile), 'All mobile numbers'),
    selectFilterField('email', 'Email', uniqueNameOptions(items, (row) => row.email), 'All emails'),
    selectFilterField('city', 'City', uniqueNameOptions(items, (row) => row.city), 'All cities'),
    selectFilterField('gstin', 'GSTIN', uniqueNameOptions(items, (row) => row.gstin), 'All GSTIN'),
  ]), [items])
  useEffect(() => {
    if (params.get('create') !== '1') return
    setEditing(null)
    setClone(null)
    setModalOpen(true)
    const next = new URLSearchParams(params)
    next.delete('create')
    setParams(next, { replace: true })
  }, [params, setParams])

  const filteredItems = useMemo(() => applyTableFilters(items, {
    sortBy,
    getName: (row) => row.name || row.vendor_code,
    getCreatedAt: (row) => row.created_at,
  }), [items, sortBy])

  const pagedItems = filteredItems
  const {
    isVisible: isVendorColumnVisible,
    toggleColumn: toggleVendorColumn,
    resetColumns: resetVendorColumns,
    columnDefs: vendorPickerColumns,
    visibleColumnIds: vendorVisibleColumnIds,
    columnOrder: vendorColumnOrder,
    reorderColumns: reorderVendorColumns,
    moveColumn: moveVendorColumn,
    saveColumns: saveVendorColumns,
    makeDefaultColumns,
    makingDefault,
  } = useTableColumnPrefs('masters-vendors', VENDOR_COLUMNS)

  const openCreate = () => {
    setEditing(null)
    setClone(null)
    setModalOpen(true)
  }

  const openDuplicate = (row) => {
    setEditing(null)
    setClone(createMasterClone('vendor', row))
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    setClone(null)
  }

  const openView = (row) => {
    if (!org?.slug || !row?.id) return
    navigate(orgPath(org.slug, `masters/vendors/${row.id}`))
  }

  const openEdit = (row) => {
    setEditing(row)
    setClone(null)
    setModalOpen(true)
  }

  const handleSave = async (payload) => {
    const saved = editing?.id
      ? await update(editing.id, payload)
      : await create(prepareMasterCloneCreate('vendor', clone, payload))
    closeModal()
    return saved
  }

  const handleDelete = async (row) => {
    const label = row.vendor_code || row.name
    if (!(await requestDelete({ title: 'Delete vendor', message: `Delete vendor "${label}"?` }))) return
    await remove(row.id)
  }

  return (
    <div className="company-page">
      <header className="company-page__header">
        <MastersBack />
        <h1 className="company-page__title">Vendors</h1>
        <p className="company-page__subtitle">
          Maintain vendor contact, address, taxation, and bank details.
        </p>
      </header>

      <div className="company-page__content">
        <div className="company-panel">
          <div className="company-panel__toolbar company-panel__toolbar--filters">
            <TableFilterToolbar
              search={{
                value: search,
                onChange: setSearch,
                placeholder: 'Search vendor ID, name, contact, GSTIN…',
                ariaLabel: 'Search vendors',
              }}
              filter={{
                fields: vendorFilterFields,
                values: columnFilters,
                onChange: setColumnFilters,
              }}
              sort={{ value: sortBy, onChange: setSortBy, options: TABLE_SORT_OPTIONS }}
              actions={(
                <>
                  <ExportCsvButton
                    busy={exporting}
                    onClick={async () => {
                      setExporting(true)
                      try {
                        const file = await exportVendors({
                          search: debouncedSearch || undefined,
                          filters: listFilters,
                        })
                        downloadBlobFile(file)
                      } finally {
                        setExporting(false)
                      }
                    }}
                  />
                  {canAdd && (
                    <MasterBulkActions
                      onDownload={handleDownloadTemplate}
                      bulkBusy={bulkBusy}
                      bulkProgress={bulkProgress}
                      bulkInputRef={bulkInputRef}
                      onFileChange={handleBulkFile}
                      addLabel="+ Add Vendor"
                      onAdd={openCreate}
                      title="Import vendors"
                      description="Download the Vendor Master sample, enter one vendor per row, then upload the completed .xlsx file. Vendor Name is required; leave Vendor ID blank to auto-generate (Ven-0001, Ven-0002, …). Pick City and State from the Valid values sheet and enter only the city name in City. PAN, mobile, email, pincode and IFSC are validated on upload. If any rows fail, download the failed-rows file, fix the Import errors column, remove it, and upload again."
                      noun="vendor"
                      bulkError={bulkError}
                      bulkResult={bulkResult}
                    />
                  )}
                </>
              )}
              columnPicker={(
                <TableColumnPicker
                  columnDefs={vendorPickerColumns}
                  visibleColumnIds={vendorVisibleColumnIds}
                  columnOrder={vendorColumnOrder}
                  onToggle={toggleVendorColumn}
                  onReset={resetVendorColumns}
                  onReorder={reorderVendorColumns}
                  onMove={moveVendorColumn}
                  onSave={saveVendorColumns}
                  onMakeDefault={makeDefaultColumns}
                  makingDefault={makingDefault}
                />
              )}
            />
          </div>

          {error && <div className="company-alert" role="alert">{error}</div>}
          {bulkError && <div className="company-error">{bulkError}</div>}
          <MasterBulkResult result={bulkResult} noun="vendor" />

          {loading ? (
            <div className="company-loading">Loading vendors…</div>
          ) : (
            <div className="company-table-wrap">
              <div className="company-table-scroll">
                <table className="company-table master-table">
                  <thead>
                    <tr>
                      {VENDOR_COLUMNS.filter((col) => col.id !== 'actions' && isVendorColumnVisible(col.id)).map((col) => (
                        <DataColumnHead
                          key={col.id}
                          columnId={col.id}
                          label={columnHeaderLabel(VENDOR_COLUMNS, col.id)}
                          filters={columnFilters}
                          onFilter={(id, value) => updateColumnFilter(setColumnFilters, id, value)}
                        />
                      ))}
                      {canManage && isVendorColumnVisible('actions') && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedItems.length === 0 ? (
                      <TableEmptyRow colSpan={vendorVisibleColumnIds.filter((id) => id !== 'actions' || canManage).length}>
                        {items.length === 0
                          ? (canAdd ? 'No vendors yet. Click "Add Vendor" to create one.' : 'No vendors yet.')
                          : 'No vendors match your filters.'}
                      </TableEmptyRow>
                    ) : pagedItems.map((row) => (
                      <tr
                        key={row.id}
                        {...tableRowClickProps({
                          onOpen: () => openView(row),
                          label: `View ${row.name}`,
                        })}
                      >
                        {isVendorColumnVisible('vendor_code') && (
                          <td>{renderVendorCell(row, 'vendor_code')}</td>
                        )}
                        {isVendorColumnVisible('name') && (
                          <td>{renderVendorCell(row, 'name')}</td>
                        )}
                        {isVendorColumnVisible('contact_person') && (
                          <td>{renderVendorCell(row, 'contact_person')}</td>
                        )}
                        {isVendorColumnVisible('mobile') && (
                          <td>{renderVendorCell(row, 'mobile')}</td>
                        )}
                        {isVendorColumnVisible('email') && (
                          <td>{renderVendorCell(row, 'email')}</td>
                        )}
                        {isVendorColumnVisible('city') && (
                          <td>{renderVendorCell(row, 'city')}</td>
                        )}
                        {isVendorColumnVisible('state') && (
                          <td>{renderVendorCell(row, 'state')}</td>
                        )}
                        {isVendorColumnVisible('pincode') && (
                          <td>{renderVendorCell(row, 'pincode')}</td>
                        )}
                        {isVendorColumnVisible('address_line1') && (
                          <td>{renderVendorCell(row, 'address_line1')}</td>
                        )}
                        {isVendorColumnVisible('address_line2') && (
                          <td>{renderVendorCell(row, 'address_line2')}</td>
                        )}
                        {isVendorColumnVisible('gstin') && (
                          <td>{renderVendorCell(row, 'gstin')}</td>
                        )}
                        {isVendorColumnVisible('pan') && (
                          <td>{renderVendorCell(row, 'pan')}</td>
                        )}
                        {isVendorColumnVisible('bank_account_number') && (
                          <td>{renderVendorCell(row, 'bank_account_number')}</td>
                        )}
                        {isVendorColumnVisible('bank_name') && (
                          <td>{renderVendorCell(row, 'bank_name')}</td>
                        )}
                        {isVendorColumnVisible('account_name') && (
                          <td>{renderVendorCell(row, 'account_name')}</td>
                        )}
                        {isVendorColumnVisible('ifsc_code') && (
                          <td>{renderVendorCell(row, 'ifsc_code')}</td>
                        )}
                        {isVendorColumnVisible('branch') && (
                          <td>{renderVendorCell(row, 'branch')}</td>
                        )}
                        {canManage && isVendorColumnVisible('actions') && (
                          <td onClick={stopTableRowClick}>
                            <div className="company-table__actions">
                              {canEdit && (
                                <button
                                  type="button"
                                  className="company-btn company-btn--secondary company-btn--compact company-btn--icon"
                                  onClick={() => openEdit(row)}
                                  aria-label={`Edit ${row.name}`}
                                  title="Edit"
                                >
                                  <EditIcon />
                                </button>
                              )}
                              {canAdd && (
                                <DuplicateRowButton
                                  onClick={() => openDuplicate(row)}
                                  disabled={saving}
                                  label={`Duplicate ${row.name}`}
                                />
                              )}
                              {canRemove && (
                                <button
                                  type="button"
                                  className="company-btn company-btn--danger company-btn--compact company-btn--icon"
                                  onClick={() => handleDelete(row)}
                                  disabled={saving}
                                  aria-label={`Delete ${row.name}`}
                                  title="Delete"
                                >
                                  <TrashIcon />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <TablePagination {...pagination} />
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <VendorModal
          key={editing?.id ?? (clone ? `clone-${clone.source.id}` : 'new')}
          vendor={editing || clone?.draft || null}
          saving={saving}
          onClose={closeModal}
          onSave={handleSave}
        />
      )}
      {deleteModal}
    </div>
  )
}
