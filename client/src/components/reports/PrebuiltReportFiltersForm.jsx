import { useMemo } from 'react'
import { useMasterOptions } from '../../hooks/useMasterOptions'
import { workCenterSelectOptions } from '../../lib/workCenterOptions'
import FilterableSelect from '../ui/FilterableSelect'
import './PrebuiltGenerateModal.css'
import './PrebuiltReportFiltersForm.css'

const REQUEST_TYPE_OPTIONS = [
  { value: 'inter_department', label: 'Inter department' },
  { value: 'intra_department', label: 'Intra department' },
  { value: 'user_self', label: 'User self' },
  { value: 'manual', label: 'Manual' },
]

const BREAKDOWN_OPTIONS = [
  { value: 'yes', label: 'Breakdown' },
  { value: 'no', label: 'Non-breakdown' },
]

const CONVERSION_OPTIONS = [
  { value: 'converted', label: 'Converted' },
  { value: 'not_converted', label: 'Not converted' },
]

const DATE_BASIS_OPTIONS = [
  { value: 'created', label: 'Created Date' },
  { value: 'completion', label: 'Completion Date' },
  { value: 'due', label: 'Due Date' },
  { value: 'breakdown', label: 'Breakdown Date' },
]

const SOURCE_TYPE_OPTIONS = [
  { value: 'approved_work_request', label: 'Work request' },
  { value: 'manual', label: 'Manual' },
  { value: 'user_self_request', label: 'User self request' },
]

const PM_VS_SOURCE_TYPE_OPTIONS = [
  { value: 'preventive_maintenance', label: 'Preventive maintenance (SCWO)' },
  { value: 'approved_work_request', label: 'Work request' },
  { value: 'manual', label: 'Manual' },
  { value: 'user_self_request', label: 'User self request' },
]

const AGING_BUCKET_OPTIONS = [
  { value: '0-3', label: '0–3 Days' },
  { value: '4-7', label: '4–7 Days' },
  { value: '8-15', label: '8–15 Days' },
  { value: '16-30', label: '16–30 Days' },
  { value: '30-plus', label: 'Above 30 Days' },
]

const COMPLETION_CLASS_OPTIONS = [
  { value: 'on_time', label: 'On Time' },
  { value: 'late', label: 'Late' },
  { value: 'no_due_date', label: 'No Due Date' },
]

function selectOptions(list) {
  return (list || []).map((row) => ({
    value: row.value ?? row.id ?? '',
    label: row.label ?? row.name ?? String(row.value || ''),
  })).filter((row) => row.value)
}

function dateRangeHint(reportKey) {
  if (reportKey === 'warranty-expiry') return ' (Coverage End Date)'
  if (reportKey === 'vendor-activity') return ' (Work Order Created)'
  if (reportKey === 'support-ticket-summary') return ' (Ticket Created)'
  if (reportKey === 'technician-workload') return ' (Assignment Date)'
  return ''
}

/**
 * Shared filter fields for all 17 prebuilt reports.
 * Used by the configure window (and optionally the legacy modal).
 */
export default function PrebuiltReportFiltersForm({
  report,
  filters,
  filterOptions = {},
  onChange,
  showSummaryToggle = true,
  className = '',
}) {
  const enabled = useMemo(() => new Set(report?.filters || []), [report])
  const needsWorkCenter = enabled.has('work_center')
  const { options: workCenterRows, loading: workCentersLoading } = useMasterOptions('work_centers', {
    enabled: needsWorkCenter,
  })
  const workCenterOptions = useMemo(
    () => workCenterSelectOptions(workCenterRows, filters.work_center),
    [workCenterRows, filters.work_center],
  )

  const setField = (key, value) => {
    onChange?.({ ...filters, [key]: value })
  }

  return (
    <div className={`prebuilt-filters-form ${className}`.trim()}>
      {enabled.has('date_range') ? (
        <label className="prebuilt-generate-modal__field">
          <span>
            Date Range
            {dateRangeHint(report?.key)}
            {' '}
            <em>*</em>
          </span>
          <div className="prebuilt-generate-modal__dates">
            <input
              type="date"
              value={filters.from_date || ''}
              onChange={(e) => setField('from_date', e.target.value)}
              required
            />
            <span>–</span>
            <input
              type="date"
              value={filters.to_date || ''}
              onChange={(e) => setField('to_date', e.target.value)}
              required
            />
          </div>
        </label>
      ) : null}

      {enabled.has('location') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Location</span>
          <FilterableSelect
            value={filters.location_id || ''}
            onChange={(value) => setField('location_id', value)}
            options={[{ value: '', label: 'All Locations' }, ...selectOptions(filterOptions.locations)]}
          />
        </label>
      ) : null}

      {enabled.has('date_basis') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Date Basis</span>
          <FilterableSelect
            value={filters.date_basis || report?.defaultDateBasis || 'created'}
            onChange={(value) => setField('date_basis', value)}
            options={DATE_BASIS_OPTIONS.filter((opt) => {
              if (report?.key === 'wo-breakdown') return opt.value === 'breakdown' || opt.value === 'created'
              if (report?.key === 'wo-completion') return opt.value !== 'breakdown'
              if (report?.key?.startsWith('wo-')) return opt.value !== 'breakdown'
              return true
            })}
          />
        </label>
      ) : null}

      {enabled.has('department') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Department</span>
          <FilterableSelect
            value={filters.order_from || ''}
            onChange={(value) => setField('order_from', value)}
            options={[{ value: '', label: 'All Departments' }, ...selectOptions(filterOptions.departments)]}
          />
        </label>
      ) : null}

      {enabled.has('area') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Area</span>
          <FilterableSelect
            value={filters.area_id || ''}
            onChange={(value) => setField('area_id', value)}
            options={[
              { value: '', label: 'All Areas' },
              ...selectOptions(
                [...new Map((filterOptions.equipment || [])
                  .filter((row) => row.area_id)
                  .map((row) => [row.area_id, { value: row.area_id, label: row.area_name || row.area_id }]))
                  .values()],
              ),
            ]}
          />
        </label>
      ) : null}

      {enabled.has('equipment') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Equipment / Asset</span>
          <FilterableSelect
            value={filters.equipment_id || ''}
            onChange={(value) => setField('equipment_id', value)}
            options={[
              { value: '', label: 'All Assets' },
              ...selectOptions((filterOptions.equipment || []).map((row) => ({
                value: row.id,
                label: row.code ? `${row.code} — ${row.name}` : row.name,
              }))),
            ]}
          />
        </label>
      ) : null}

      {needsWorkCenter ? (
        <label className="prebuilt-generate-modal__field">
          <span>Work Center</span>
          <FilterableSelect
            value={filters.work_center || ''}
            onChange={(value) => setField('work_center', value)}
            options={workCenterOptions}
            getOptionValue={(row) => row.value}
            getOptionLabel={(row) => row.label}
            placeholder={workCentersLoading ? 'Loading…' : 'All work centers'}
            emptyLabel="All work centers"
            disabled={workCentersLoading}
            allowEmpty
          />
        </label>
      ) : null}

      {enabled.has('request_type') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Request Type</span>
          <FilterableSelect
            value={filters.request_type || ''}
            onChange={(value) => setField('request_type', value)}
            options={[{ value: '', label: 'All Types' }, ...REQUEST_TYPE_OPTIONS]}
          />
        </label>
      ) : null}

      {enabled.has('status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>{report?.key?.startsWith('wo-') ? 'Work Order Status' : 'Status'}</span>
          <FilterableSelect
            value={filters.status || ''}
            onChange={(value) => setField('status', value)}
            options={[{ value: '', label: 'All Statuses' }, ...selectOptions(filterOptions.statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('execution_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Execution Status</span>
          <input
            type="text"
            value={filters.execution_status || ''}
            onChange={(e) => setField('execution_status', e.target.value)}
            placeholder="All execution statuses"
          />
        </label>
      ) : null}

      {enabled.has('priority') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Priority</span>
          <FilterableSelect
            value={filters.priority || ''}
            onChange={(value) => setField('priority', value)}
            options={[{ value: '', label: 'All Priorities' }, ...selectOptions(filterOptions.priorities)]}
          />
        </label>
      ) : null}

      {enabled.has('breakdown') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Breakdown</span>
          <FilterableSelect
            value={filters.is_breakdown || ''}
            onChange={(value) => setField('is_breakdown', value)}
            options={[{ value: '', label: 'All' }, ...BREAKDOWN_OPTIONS]}
          />
        </label>
      ) : null}

      {enabled.has('requester') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Requester</span>
          <FilterableSelect
            value={filters.reported_by || ''}
            onChange={(value) => setField('reported_by', value)}
            options={[{ value: '', label: 'All Requesters' }, ...selectOptions(filterOptions.reported_by)]}
          />
        </label>
      ) : null}

      {enabled.has('approver') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Approver</span>
          <FilterableSelect
            value={filters.approved_by || ''}
            onChange={(value) => setField('approved_by', value)}
            options={[{ value: '', label: 'All Approvers' }, ...selectOptions(filterOptions.created_by)]}
          />
        </label>
      ) : null}

      {enabled.has('conversion_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Conversion Status</span>
          <FilterableSelect
            value={filters.conversion_status || ''}
            onChange={(value) => setField('conversion_status', value)}
            options={[{ value: '', label: 'All' }, ...CONVERSION_OPTIONS]}
          />
        </label>
      ) : null}

      {enabled.has('source_type') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Work Order Source</span>
          <FilterableSelect
            value={filters.source_type || ''}
            onChange={(value) => setField('source_type', value)}
            options={[
              { value: '', label: 'All Sources' },
              ...(report?.key === 'pm-vs-breakdown' ? PM_VS_SOURCE_TYPE_OPTIONS : SOURCE_TYPE_OPTIONS),
            ]}
          />
        </label>
      ) : null}

      {enabled.has('assigned_to') ? (
        <label className="prebuilt-generate-modal__field">
          <span>{report?.key === 'support-ticket-summary' ? 'Assigned Support Agent' : 'Assigned Technician'}</span>
          <FilterableSelect
            value={filters.assigned_to || ''}
            onChange={(value) => setField('assigned_to', value)}
            options={[
              {
                value: '',
                label: report?.key === 'support-ticket-summary' ? 'All Agents' : 'All Technicians',
              },
              ...selectOptions(filterOptions.assigned_to),
            ]}
          />
        </label>
      ) : null}

      {enabled.has('aging_bucket') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Aging Bucket</span>
          <FilterableSelect
            value={filters.aging_bucket || ''}
            onChange={(value) => setField('aging_bucket', value)}
            options={[{ value: '', label: 'All Buckets' }, ...AGING_BUCKET_OPTIONS]}
          />
        </label>
      ) : null}

      {enabled.has('completion_classification') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Completion Classification</span>
          <FilterableSelect
            value={filters.completion_classification || ''}
            onChange={(value) => setField('completion_classification', value)}
            options={[{ value: '', label: 'All' }, ...COMPLETION_CLASS_OPTIONS]}
          />
        </label>
      ) : null}

      {enabled.has('activity_type') ? (
        <label className="prebuilt-generate-modal__field">
          <span>PM Activity Type</span>
          <FilterableSelect
            value={filters.activity_type_id || ''}
            onChange={(value) => setField('activity_type_id', value)}
            options={[{ value: '', label: 'All Activity Types' }, ...selectOptions(filterOptions.activity_types)]}
          />
        </label>
      ) : null}

      {enabled.has('schedule_type') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Schedule Type</span>
          <FilterableSelect
            value={filters.schedule_type || ''}
            onChange={(value) => setField('schedule_type', value)}
            options={[{ value: '', label: 'All Schedule Types' }, ...selectOptions(filterOptions.schedule_types)]}
          />
        </label>
      ) : null}

      {enabled.has('pm_plan') ? (
        <label className="prebuilt-generate-modal__field">
          <span>PM Plan</span>
          <FilterableSelect
            value={filters.pm_plan_id || ''}
            onChange={(value) => setField('pm_plan_id', value)}
            options={[{ value: '', label: 'All Plans' }, ...selectOptions(filterOptions.pm_plans)]}
          />
        </label>
      ) : null}

      {enabled.has('compliance_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Compliance Status</span>
          <FilterableSelect
            value={filters.compliance_status || ''}
            onChange={(value) => setField('compliance_status', value)}
            options={[{ value: '', label: 'All' }, ...selectOptions(filterOptions.compliance_statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('asset_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Asset Status</span>
          <FilterableSelect
            value={filters.asset_active || ''}
            onChange={(value) => setField('asset_active', value)}
            options={[{ value: '', label: 'All Assets' }, ...selectOptions(filterOptions.asset_statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('meter_required') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Meter Tracking</span>
          <FilterableSelect
            value={filters.meter_required || ''}
            onChange={(value) => setField('meter_required', value)}
            options={[{ value: '', label: 'All' }, ...selectOptions(filterOptions.meter_required_options)]}
          />
        </label>
      ) : null}

      {enabled.has('vendor') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Vendor</span>
          <FilterableSelect
            value={filters.vendor_id || ''}
            onChange={(value) => setField('vendor_id', value)}
            options={[{ value: '', label: 'All Vendors' }, ...selectOptions(filterOptions.vendors)]}
          />
        </label>
      ) : null}

      {enabled.has('category') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Category</span>
          <FilterableSelect
            value={filters.category_id || ''}
            onChange={(value) => setField('category_id', value)}
            options={[{ value: '', label: 'All Categories' }, ...selectOptions(filterOptions.categories)]}
          />
        </label>
      ) : null}

      {enabled.has('task_type') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Task Type</span>
          <FilterableSelect
            value={filters.task_type || ''}
            onChange={(value) => setField('task_type', value)}
            options={[{ value: '', label: 'All Types' }, ...selectOptions(filterOptions.task_types)]}
          />
        </label>
      ) : null}

      {enabled.has('overdue_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Overdue</span>
          <FilterableSelect
            value={filters.overdue_status || ''}
            onChange={(value) => setField('overdue_status', value)}
            options={[{ value: '', label: 'All' }, ...selectOptions(filterOptions.overdue_statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('expiry_period') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Expiry Period</span>
          <FilterableSelect
            value={filters.expiry_period || ''}
            onChange={(value) => setField('expiry_period', value)}
            options={[{ value: '', label: 'All Periods' }, ...selectOptions(filterOptions.expiry_periods)]}
          />
        </label>
      ) : null}

      {enabled.has('vendor_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Vendor Status</span>
          <FilterableSelect
            value={filters.vendor_active || ''}
            onChange={(value) => setField('vendor_active', value)}
            options={[{ value: '', label: 'All Vendors' }, ...selectOptions(filterOptions.vendor_statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('sla_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>SLA Status</span>
          <FilterableSelect
            value={filters.sla_status || ''}
            onChange={(value) => setField('sla_status', value)}
            options={[{ value: '', label: 'All SLA Statuses' }, ...selectOptions(filterOptions.sla_statuses)]}
          />
        </label>
      ) : null}

      {enabled.has('resolution_status') ? (
        <label className="prebuilt-generate-modal__field">
          <span>Resolution Status</span>
          <FilterableSelect
            value={filters.resolution_status || ''}
            onChange={(value) => setField('resolution_status', value)}
            options={[{ value: '', label: 'All' }, ...selectOptions(filterOptions.resolution_statuses)]}
          />
        </label>
      ) : null}

      {showSummaryToggle ? (
        <label className="prebuilt-generate-modal__check">
          <input
            type="checkbox"
            checked={filters.include_summary !== false}
            onChange={(e) => setField('include_summary', e.target.checked)}
          />
          <span>Include Summary (KPIs & Charts)</span>
        </label>
      ) : null}
    </div>
  )
}
