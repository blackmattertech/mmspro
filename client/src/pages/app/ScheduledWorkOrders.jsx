import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import {
  getScheduledWorkOrders,
  getScheduledWorkOrder,
} from '../../lib/api-work-orders'
import {
  getPmPlan,
  getPmPlans,
  createPmPlan,
  updatePmPlan,
  deletePmPlan,
  generatePmWorkOrder,
  getPmPlansTemplate,
  bulkUploadPmPlans,
} from '../../lib/api-pm'
import {
  assertCloneChanged,
  buildPmPlanCloneDraft,
  CLONE_UNCHANGED_MESSAGE,
  PM_PLAN_CLONE_COMPARE_KEYS,
  PM_PLAN_CLONE_UNIQUE_KEYS,
} from '../../lib/recordClone'
import { useWorkOrderList, listResponseCacheKey } from '../../hooks/useWorkOrderList'
import { notifyTabCountsChanged } from '../../lib/tabCountEvents'
import { useWorkOrderToolbar } from '../../hooks/useWorkOrderToolbar'
import { usePermissions } from '../../hooks/usePermissions'
import { useConfirmDelete } from '../../hooks/useConfirmDelete'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useTablePagination } from '../../hooks/useTablePagination'
import { useOpenQueryId } from '../../hooks/useOpenQueryId'
import { applyWorkOrderFilters } from '../../lib/workOrderFilters'
import { buildServerListParams } from '../../lib/serverListParams'
import { applyPmPlanFilters } from '../../lib/pmPlanFilters'
import ReceivedWorkOrderDetailModal from '../../components/workorders/ReceivedWorkOrderDetailModal'
import WorkOrdersTable from '../../components/workorders/WorkOrdersTable'
import { getEquipment } from '../../lib/api-equipment'
import PmPlansTable from '../../components/pm/PmPlansTable'
import PmPlanModal from '../../components/pm/PmPlanModal'
import PmPlanDetailModal from '../../components/pm/PmPlanDetailModal'
import TemplatesButton from '../../components/templates/TemplatesButton'
import { applyRecordTemplate } from '../../lib/api-record-templates'
import {
  useMasterBulkUpload,
  MasterBulkActions,
} from '../../components/company/MasterBulkUpload'
import '../../components/company/CompanyShared.css'
import '../../components/workorders/WorkOrdersPage.css'
import '../../components/pm/Pm.css'

const SCHEDULED_COLUMNS = ['wo_number', 'summary', 'work_request', 'scheduled_at', 'assignees', 'status', 'priority', 'progress']

export default function ScheduledWorkOrders() {
  const { requestDelete, deleteModal } = useConfirmDelete()
  const outlet = useOutletContext() || {}
  const {
    view = 'plans',
    setView,
    search = '',
    locationFilter = 'all',
    sortBy = 'newest',
    advancedRules = [],
    fieldFilter = { field: '', value: '' },
    locations = [],
    pmVisibleColumnIds,
    pmColumnDefs,
    columnFilters = {},
    setColumnFilter,
    headerSort = null,
    setHeaderSort,
    statusFilters = [],
    reportStatusCounts = null,
  } = outlet
  const { setToolbar, clearToolbar } = useWorkOrderToolbar()
  const { canCreate, canUpdate, canDelete } = usePermissions()
  const canAdd = canCreate('work_orders_scheduled') || canCreate('work_orders')
  const canEdit = canUpdate('work_orders_scheduled') || canUpdate('work_orders')
  const canRemove = canDelete('work_orders_scheduled') || canDelete('work_orders')

  const [plans, setPlans] = useState([])
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [planModal, setPlanModal] = useState(null)
  const [detailPlan, setDetailPlan] = useState(null)
  const [duplicatingId, setDuplicatingId] = useState(null)
  const [selectedId, setSelectedId, closeSelected] = useOpenQueryId()
  const [params, setParams] = useSearchParams()
  const planId = params.get('plan')

  useEffect(() => {
    if (params.get('create') !== '1') return undefined
    setView?.('plans')
    setPlanModal({})
    const next = new URLSearchParams(params)
    next.delete('create')
    setParams(next, { replace: true })
    return undefined
  }, [params, setParams, setView])

  useEffect(() => {
    const equipmentId = params.get('equipment_id')
    if (!equipmentId) return undefined
    let cancelled = false
    getEquipment(equipmentId)
      .then((row) => {
        if (cancelled || !row) return
        setView?.('plans')
        setPlanModal({
          equipment_id: row.id,
          location_id: row.location_id || '',
          department_id: row.department_id || '',
          area_id: row.area_id || '',
        })
        const next = new URLSearchParams(params)
        next.delete('equipment_id')
        setParams(next, { replace: true })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [params, setParams, setView])

  const debouncedSearch = useDebouncedValue(search)
  const [listTotal, setListTotal] = useState(0)
  const pagination = useTablePagination(listTotal, {
    resetKey: `${debouncedSearch}|${locationFilter}|${fieldFilter?.field}|${fieldFilter?.value}|${sortBy}`,
  })

  const fetchOrders = useCallback(
    () => getScheduledWorkOrders(buildServerListParams({
      search: debouncedSearch,
      limit: pagination.pageSize,
      offset: pagination.offset,
      columnFilters,
      fieldFilter,
      statusFilters,
      headerSort,
      sortBy,
      excludeDraft: true,
    })),
    [debouncedSearch, pagination.pageSize, pagination.offset, columnFilters, fieldFilter, statusFilters, headerSort, sortBy],
  )
  const listCacheKey = useMemo(() => listResponseCacheKey('wo-scheduled', {
    search: debouncedSearch,
    limit: pagination.pageSize,
    offset: pagination.offset,
    filters: columnFilters,
    field: fieldFilter?.field || '',
    value: fieldFilter?.value || '',
    statuses: statusFilters,
    sort: headerSort?.id || '',
    sortDir: headerSort?.dir || '',
    sort_by: headerSort ? '' : sortBy,
  }), [debouncedSearch, pagination.pageSize, pagination.offset, columnFilters, fieldFilter, statusFilters, headerSort, sortBy])
  const { orders, total, statusCounts, loading, error: ordersError, reload: reloadOrders } = useWorkOrderList(fetchOrders, {
    cacheKey: listCacheKey,
    onRows: outlet.reportFilterRows || null,
  })
  useEffect(() => { setListTotal(total) }, [total])
  useEffect(() => { reportStatusCounts?.(statusCounts) }, [statusCounts, reportStatusCounts])

  const loadPlans = useCallback(async () => {
    const field = fieldFilter?.field
    const value = String(fieldFilter?.value || '').trim()
    const rows = await getPmPlans({
      search: debouncedSearch,
      limit: 200,
      filters: field && value ? { [field]: value } : undefined,
    })
    setPlans(rows)
  }, [debouncedSearch, fieldFilter])

  useEffect(() => {
    if (!planId && selectedId) setView?.('orders')
  }, [planId, selectedId, setView])

  useEffect(() => {
    if (!planId) return undefined
    let cancelled = false
    setView?.('plans')
    getPmPlan(planId)
      .then((plan) => {
        if (!cancelled && plan) setDetailPlan(plan)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
    return () => { cancelled = true }
  }, [planId, setView])

  const closePlanModal = () => {
    setPlanModal(null)
  }

  const closeDetailPlan = () => {
    setDetailPlan(null)
    if (!params.has('plan')) return
    const next = new URLSearchParams(params)
    next.delete('plan')
    setParams(next, { replace: true })
  }

  const openDetailPlan = (plan) => {
    if (!plan?.id) return
    setDetailPlan(plan)
    const next = new URLSearchParams(params)
    next.set('plan', plan.id)
    setParams(next, { replace: true })
  }

  const reloadMeta = useCallback(async () => {
    setLoadingMeta(true)
    setError(null)
    try {
      await loadPlans()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingMeta(false)
    }
  }, [loadPlans])

  const {
    bulkInputRef,
    bulkBusy,
    bulkProgress,
    bulkError,
    bulkResult,
    handleDownloadTemplate,
    handleBulkFile,
  } = useMasterBulkUpload({
    downloadTemplate: getPmPlansTemplate,
    upload: bulkUploadPmPlans,
    onSuccess: () => loadPlans(),
    defaultFilename: 'pm-plans-template.xlsx',
  })
  const bulkActionsRef = useRef({ handleDownloadTemplate, handleBulkFile })
  bulkActionsRef.current = { handleDownloadTemplate, handleBulkFile }

  useEffect(() => {
    reloadMeta()
  }, [reloadMeta])

  const handleApplyTemplate = useCallback(async (row) => {
    if (!row?.id) return
    setError(null)
    try {
      const applied = await applyRecordTemplate(row.id)
      setView?.('plans')
      setPlanModal({
        ...(applied?.payload || {}),
        __template: true,
        __templateKey: applied?.id || row.id,
      })
    } catch (err) {
      setError(err.message || 'Could not apply template')
    }
  }, [setView])

  useEffect(() => {
    const actions = (
      <>
        {canAdd && view === 'plans' && (
          <>
            <TemplatesButton
              moduleKey="work_orders_scheduled"
              disabled={saving || Boolean(duplicatingId)}
              onSelect={handleApplyTemplate}
            />
            <MasterBulkActions
              onDownload={() => bulkActionsRef.current.handleDownloadTemplate()}
              bulkBusy={bulkBusy}
              bulkProgress={bulkProgress}
              bulkInputRef={bulkInputRef}
              onFileChange={(event) => bulkActionsRef.current.handleBulkFile(event)}
              addLabel="+ PM Plan"
              onAdd={() => setPlanModal({})}
              title="Import PM plans"
              noun="PM plan"
              bulkError={bulkError}
              bulkResult={bulkResult}
            />
          </>
        )}
      </>
    )
    setToolbar(null, actions)
    return () => clearToolbar()
  }, [
    view,
    canAdd,
    setToolbar,
    clearToolbar,
    bulkBusy,
    bulkError,
    bulkResult,
    bulkProgress,
    saving,
    duplicatingId,
    handleApplyTemplate,
  ])

  const filteredOrders = useMemo(
    () => applyWorkOrderFilters(orders, { search: '', locationFilter, advancedRules, locations }),
    [orders, locationFilter, sortBy, advancedRules, fieldFilter, locations],
  )

  const filteredPlans = useMemo(() => {
    const rows = applyPmPlanFilters(plans, {
      search,
      locationFilter,
      sortBy,
      advancedRules,
      locations,
      columnFilters,
    })
    if (!statusFilters.length) return rows
    const selected = new Set(statusFilters)
    return rows.filter((plan) => selected.has(String(plan.status || '')))
  }, [plans, search, locationFilter, sortBy, advancedRules, locations, statusFilters, columnFilters])

  const handleSavePlan = async (payload) => {
    setSaving(true)
    setError(null)
    try {
      if (planModal?.id) {
        await updatePmPlan(planModal.id, payload)
      } else {
        if (planModal?.clone_of_id) {
          const check = assertCloneChanged({
            source: planModal,
            next: payload,
            uniqueKeys: PM_PLAN_CLONE_UNIQUE_KEYS,
            compareKeys: PM_PLAN_CLONE_COMPARE_KEYS,
          })
          if (!check.ok) {
            throw new Error(check.message || CLONE_UNCHANGED_MESSAGE)
          }
        }
        const createBody = {
          ...payload,
          ...(planModal?.clone_of_id ? { clone_of_id: planModal.clone_of_id } : {}),
        }
        await createPmPlan(createBody)
      }
      notifyTabCountsChanged('pm')
      notifyTabCountsChanged('work_orders')
      setPlanModal(null)
      await loadPlans()
    } catch (err) {
      setError(err.message)
      throw err
    } finally {
      setSaving(false)
    }
  }

  const handleGenerate = async (plan) => {
    setError(null)
    try {
      await generatePmWorkOrder(plan.id)
      notifyTabCountsChanged('pm')
      notifyTabCountsChanged('work_orders')
      await loadPlans()
      setView('orders')
    } catch (err) {
      setError(err.message)
    }
  }

  const handleDeletePlan = async (plan) => {
    if (!(await requestDelete({
      title: 'Delete PM plan',
      message: `Delete plan "${plan.name || plan.title || 'this plan'}"?`,
    }))) return
    setError(null)
    try {
      await deletePmPlan(plan.id)
      notifyTabCountsChanged('pm')
      await loadPlans()
    } catch (err) {
      setError(err.message)
    }
  }

  const handleDuplicatePlan = async (plan) => {
    setError(null)
    setDuplicatingId(plan.id)
    try {
      // Prefer a fresh full plan so technicians / schedule fields are complete.
      const full = plan?.id ? await getPmPlan(plan.id).catch(() => plan) : plan
      setView?.('plans')
      setPlanModal(buildPmPlanCloneDraft(full || plan))
    } catch (err) {
      setError(err.message)
    } finally {
      setDuplicatingId(null)
    }
  }

  return (
    <>
      {(error || ordersError) && (
        <div className="wo-alert wo-alert--error" role="alert">{error || ordersError}</div>
      )}

      {view === 'plans' && (
        loadingMeta ? (
          <div className="company-loading">Loading...</div>
        ) : (
          <PmPlansTable
            plans={filteredPlans}
            totalCount={plans.length}
            columnDefs={pmColumnDefs}
            visibleColumnIds={pmVisibleColumnIds}
            canAdd={canAdd}
            canEdit={canEdit}
            canRemove={canRemove}
            canSaveTemplate={canAdd}
            duplicatingId={duplicatingId}
            onGenerate={handleGenerate}
            onDuplicate={handleDuplicatePlan}
            onOpen={openDetailPlan}
            onEdit={setPlanModal}
            onDelete={handleDeletePlan}
            headerSort={headerSort}
            onHeaderSort={setHeaderSort}
            columnFilters={columnFilters}
            onColumnFilter={setColumnFilter}
          />
        )
      )}

      {view === 'orders' && (
        loading ? (
          <div className="company-loading">Loading...</div>
        ) : (
          <WorkOrdersTable
            orders={filteredOrders}
            totalCount={total}
            pagination={pagination}
            serverPaged
            columns={SCHEDULED_COLUMNS}
            columnLabels={{ wo_number: 'SCWO #' }}
            tableId="work-orders-scheduled"
            emptyTitle="No scheduled work orders yet."
            emptyHint="Activate a PM plan and the scheduler will generate work orders before each due date. You can also click Generate on a plan."
            onView={setSelectedId}
            paginationResetKey={`${search}|${locationFilter}|${fieldFilter?.field}|${fieldFilter?.value}|${sortBy}`}
            headerSort={headerSort}
            onHeaderSort={setHeaderSort}
            columnFilters={columnFilters}
            onColumnFilter={setColumnFilter}
          />
        )
      )}

      {selectedId && (
        <ReceivedWorkOrderDetailModal
          orderId={selectedId}
          fetchWorkOrder={getScheduledWorkOrder}
          onClose={closeSelected}
          onAssignmentUpdated={() => reloadOrders({ silent: true })}
        />
      )}

      {detailPlan && (
        <PmPlanDetailModal
          planId={detailPlan.id}
          plan={detailPlan}
          onClose={closeDetailPlan}
          canSaveTemplate={canAdd}
        />
      )}

      {planModal && (
        <PmPlanModal
          plan={
            planModal.id
            || planModal.equipment_id
            || planModal.clone_of_id
            || planModal.__clone
            || planModal.__template
              ? planModal
              : null
          }
          saving={saving}
          onClose={closePlanModal}
          onSave={handleSavePlan}
          onApplyTemplate={canAdd ? handleApplyTemplate : undefined}
        />
      )}
      {deleteModal}
    </>
  )
}
