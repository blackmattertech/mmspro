import { lazy, Suspense, useEffect, useState } from 'react'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { useWorkOrderDetail } from '../../hooks/useWorkOrderList'
import { getReceivedWorkOrder } from '../../lib/api-work-orders'
import { notifyTabCountsChanged } from '../../lib/tabCountEvents'
import { getWorkOrderFileSignedUrl } from '../../lib/workOrderAssets'
import { getStoredWorkOrderFiles } from '../../lib/workOrderFileValues'
import { useOrgStatusOptions } from '../../hooks/useOrgStatusOptions'
import { formatWorkOrderStatusLabel } from '../../lib/workOrderStatusLabel'
import PageBack from '../shared/PageBack'
import EditIcon from '../ui/EditIcon'
import SaveAsTemplateButton from '../templates/SaveAsTemplateButton'
import EmployeeAvatar from '../company/EmployeeAvatar'
import PersonChip from '../shared/PersonChip'
import RichTextDisplay from '../shared/RichTextDisplay'
import WorkOrderAssignmentActions from './WorkOrderAssignmentActions'
import WorkOrderSectionJourney from './WorkOrderSectionJourney'
import { formatDisplayDateTime } from '../../lib/displayDate'

const WorkOrderLifecyclePanel = lazy(() => import('./WorkOrderLifecyclePanel'))
import WorkRequestFormSections from './WorkRequestFormSections'
import { requestTypeLabel } from '../workrequests/WorkRequestDetailModal'
import '../shared/RecordDetailLayout.css'
import '../dashboard/CreateWorkOrderModal.css'
import '../company/CompanyShared.css'
import '../workrequests/WorkRequests.css'
import './ManualWorkOrder.css'

function formatDate(value) {
  if (!value) return '—'
  return formatDisplayDateTime(value) || '—'
}

function MetaItem({ label, children, wide = false }) {
  return (
    <div className={`wr-detail-meta__item${wide ? ' wr-detail-meta__item--wide' : ''}`}>
      <span className="wo-received-detail__label">{label}</span>
      <div className="wr-detail-meta__value">{children}</div>
    </div>
  )
}

function fieldHasDisplayValue(field) {
  const type = field.field_type

  if (type === 'checkbox') {
    if (Array.isArray(field.value_json?.values)) return field.value_json.values.length > 0
    if (field.value_json?.checked != null) return true
    return Boolean(String(field.value_text || '').trim())
  }

  if (type === 'file' || type === 'image') {
    return getStoredWorkOrderFiles(field.value_json).length > 0
  }

  return Boolean(String(field.value_text || '').trim())
}

function visibleDetailSections(sections, hierarchy = []) {
  const coveredNames = new Set(
    (hierarchy || [])
      .map((step) => String(step.field_name || '').trim().toLowerCase())
      .filter(Boolean),
  )

  return (sections || [])
    .map((section) => {
      const seenNames = new Set()
      const fields = (section.fields || []).filter((field) => {
        if (!fieldHasDisplayValue(field)) return false
        const name = String(field.name || '').trim().toLowerCase()
        if (!name || coveredNames.has(name) || seenNames.has(name)) return false
        seenNames.add(name)
        return true
      })
      return { ...section, fields }
    })
    .filter((section) => section.fields.length)
}

function FieldValue({ field }) {
  const type = field.field_type

  if (type === 'checkbox') {
    if (Array.isArray(field.value_json?.values)) {
      return <span>{field.value_json.values.length ? field.value_json.values.join(', ') : '—'}</span>
    }
    if (field.value_json?.checked == null && field.value_text == null) return <span>—</span>
    return <span>{field.value_json?.checked ? 'Yes' : 'No'}</span>
  }

  if (type === 'file' || type === 'image') {
    const stored = getStoredWorkOrderFiles(field.value_json)
    if (!stored.length) return <span>—</span>

    const openFile = async (path) => {
      const url = await getWorkOrderFileSignedUrl(path)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
    }

    return (
      <ul className="wo-received-detail__files">
        {stored.map((meta) => (
          <li key={meta.path}>
            <button
              type="button"
              className="wo-received-detail__file-link"
              onClick={() => openFile(meta.path)}
            >
              {meta.name || 'Download file'}
            </button>
          </li>
        ))}
      </ul>
    )
  }

  return <RichTextDisplay value={field.value_text} />
}

export default function ReceivedWorkOrderDetailModal({
  orderId,
  onClose,
  fetchWorkOrder = getReceivedWorkOrder,
  onAssignmentUpdated,
  onEdit,
  canSaveTemplate = false,
  templateModuleKey = 'work_orders_manual',
}) {
  const { detail, loading, error, reload } = useWorkOrderDetail(orderId, fetchWorkOrder)
  const [localDetail, setLocalDetail] = useState(null)
  const handleBackdropClick = useBackdropClose(onClose)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  const { labelByKey: statusLabels } = useOrgStatusOptions('work_order', { includeInactive: true })
  const view = localDetail || detail

  const handleUpdated = (updated) => {
    setLocalDetail(updated)
    notifyTabCountsChanged('work_orders')
    onAssignmentUpdated?.(updated)
    reload()
  }

  const locationName = view?.assigned_location?.name
    || view?.assigned_department?.location_name
    || null
  const departmentName = view?.assigned_department?.name || null
  const assigneeNames = (view?.assignees || []).map((a) => a.name).filter(Boolean)
  const sections = visibleDetailSections(view?.sections, view?.asset_hierarchy)
  const workRequest = view?.work_request || null
  const wrEquipment = workRequest?.equipment

  return (
    <div className="wr-detail-overlay" onClick={handleBackdropClick} role="presentation">
      <div
        className="wr-detail-sheet wo-received-detail"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="wo-received-detail-title"
        aria-modal="true"
      >
        <header className="wr-detail-sheet__header">
          <div className="wr-detail-sheet__header-main">
            <PageBack onClick={onClose} label="Back to Work Orders" />
            <div className="wr-detail-sheet__heading">
              <p className="wr-detail-sheet__eyebrow">
                {workRequest ? 'Work request' : 'Work order'}
              </p>
              <h2 id="wo-received-detail-title" className="wr-detail-sheet__title">
                {workRequest
                  ? (workRequest.request_number || view?.work_request_number || (loading ? 'Loading…' : '—'))
                  : (view?.wo_number || (loading ? 'Loading…' : '—'))}
              </h2>
            </div>
          </div>
          <div className="record-detail-layout__actions">
            {onEdit && view && (
              <button
                type="button"
                className="company-btn company-btn--secondary company-btn--compact company-btn--icon"
                onClick={() => onEdit(view)}
                aria-label={`Edit ${view.wo_number || 'work order'}`}
                title="Edit"
              >
                <EditIcon />
              </button>
            )}
            {canSaveTemplate && view?.id ? (
              <SaveAsTemplateButton
                moduleKey={templateModuleKey}
                sourceRecordId={view.id}
                defaultName={view.short_description || view.wo_number || 'Work order'}
              />
            ) : null}
            <button type="button" className="wr-detail-sheet__close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
        </header>

        <div className="wr-detail-sheet__body">
          {loading && !view && <p className="wo-received-detail__status">Loading...</p>}
          {error && <p className="wo-alert wo-alert--error">{error}</p>}

          {view && (
            <div className="wr-detail-main">
              {workRequest ? (
                <div className="wr-detail-meta">
                  <MetaItem label="Status">
                    <span className={`wo-status wo-status--${view.status}`}>
                      {formatWorkOrderStatusLabel(view, statusLabels)}
                    </span>
                  </MetaItem>
                  <MetaItem label="Priority">
                    <span style={{ textTransform: 'capitalize' }}>
                      {workRequest.priority || view.priority || '—'}
                    </span>
                  </MetaItem>
                  <MetaItem label="Request type">
                    {requestTypeLabel(workRequest.request_type) || (workRequest.request_type || '').replace(/_/g, ' ') || '—'}
                  </MetaItem>
                  <MetaItem label="Job nature">
                    {workRequest.job_nature_label || workRequest.job_nature || view.job_nature || '—'}
                  </MetaItem>
                  <MetaItem label="Order from">{workRequest.order_from?.name || '—'}</MetaItem>
                  <MetaItem label="Order to">{workRequest.order_to?.name || '—'}</MetaItem>
                  {wrEquipment && (
                    <MetaItem label="Asset">
                      {[wrEquipment.name, wrEquipment.code].filter(Boolean).join(' · ') || '—'}
                    </MetaItem>
                  )}
                  <MetaItem label="Requested by">
                    {workRequest.requester ? (
                      <span className="wr-requester">
                        <EmployeeAvatar employee={workRequest.requester} size="sm" />
                        <span className="wr-requester__copy">
                          <span className="wr-requester__name">
                            {workRequest.requester.name || workRequest.requester.full_name || workRequest.requester.email || '—'}
                          </span>
                        </span>
                      </span>
                    ) : '—'}
                  </MetaItem>
                  <MetaItem label="Request date">{formatDate(workRequest.request_date)}</MetaItem>
                  <MetaItem label="Work order">{view.wo_number || '—'}</MetaItem>
                </div>
              ) : (
              <div className="wo-received-detail__meta">
                <div>
                  <span className="wo-received-detail__label">Received</span>
                  <span>{formatDate(view.created_at)}</span>
                </div>
                {view.work_request_number && (
                  <div>
                    <span className="wo-received-detail__label">Work request</span>
                    <span>{view.work_request_number}</span>
                  </div>
                )}
                <div>
                  <span className="wo-received-detail__label">Location</span>
                  <span>{locationName || '—'}</span>
                </div>
                <div>
                  <span className="wo-received-detail__label">Department</span>
                  <span>{departmentName || '—'}</span>
                </div>
                <div>
                  <span className="wo-received-detail__label">Assignees</span>
                  <span>
                    {assigneeNames.length
                      ? assigneeNames.join(', ')
                      : <span className="wo-status wo-status--unassigned">Unassigned</span>}
                  </span>
                </div>
                <div>
                  <span className="wo-received-detail__label">Created by</span>
                  <span>{view.creator ? <PersonChip person={view.creator} /> : '—'}</span>
                </div>
                <div>
                  <span className="wo-received-detail__label">Status</span>
                  <span className={`wo-status wo-status--${view.status}`}>
                    {formatWorkOrderStatusLabel(view, statusLabels)}
                  </span>
                </div>
              </div>
              )}

              {view.summary && !view.problem_description && !view.work_request && (
                <RichTextDisplay value={view.summary} className="wo-received-detail__summary" empty="" />
              )}

              <WorkOrderSectionJourney
                key={view.id}
                includeRequest={Boolean(workRequest)}
                sourceType={view.source_type}
                status={view.status}
                isBreakdown={Boolean(view.is_breakdown)}
                showAssignment={Boolean(view.assignment_actions)}
                extraSections={sections}
                renderRequest={({ sectionIds }) => (
                  <WorkRequestFormSections workRequest={workRequest} onlySectionIds={sectionIds} />
                )}
                renderAssignment={() => (
                  <WorkOrderAssignmentActions detail={view} onUpdated={handleUpdated} />
                )}
                renderProcess={({ onlySectionIds, hideRepeatedProcessHeader }) => (
                  <Suspense fallback={<div className="loading">Loading workflow…</div>}>
                    <WorkOrderLifecyclePanel
                      detail={view}
                      onUpdated={handleUpdated}
                      hideHeader={Boolean(workRequest) || hideRepeatedProcessHeader}
                      hideWorkRequestForm={Boolean(workRequest)}
                      onlySectionIds={onlySectionIds}
                    />
                  </Suspense>
                )}
                renderExtra={(section) => (
                  <section className="wo-received-detail__section">
                    <h3>{section.name}</h3>
                    <dl className="wo-received-detail__fields">
                      {section.fields.map((field) => (
                        <div key={field.id} className="wo-received-detail__field">
                          <dt>{field.name}</dt>
                          <dd><FieldValue field={field} /></dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
