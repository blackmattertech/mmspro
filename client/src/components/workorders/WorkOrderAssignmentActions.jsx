import { useEffect, useMemo, useState } from 'react'
import { useDepartments } from '../../hooks/useDepartments'
import { useEmployees } from '../../hooks/useEmployees'
import { useMasterOptions } from '../../hooks/useMasterOptions'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuth } from '../../hooks/useAuth'
import { canEditWorkOrderContent } from '../../lib/workOrderOrigin'
import { updateWorkOrderAssignment } from '../../lib/api-work-orders'
import { useFormFieldValues } from '../../hooks/useFormFieldValues'
import { isOrderFromOnlyViewer, resolveFormActors } from '../../lib/formFillership'
import { formFieldClassName } from '../../lib/formLayoutIds'
import { useFormLayout } from '../../hooks/useFormLayout'
import { jobNatureCatalogOptions, jobNatureFieldOptions, jobNatureSelectOptions } from '../../lib/jobNatureOptions'
import { requiredSystemKeys, workOrderFormIdForSource } from '../../lib/workOrderForms'
import { hydrateMasterValues } from '../../lib/formFieldSources'
import WorkOrderProcessLayout, { useWorkOrderProcessLayout } from './WorkOrderProcessLayout'
import DateField from '../ui/DateField'
import SpellcheckInput from '../shared/SpellcheckInput'
import { useTextFieldLimits } from '../../hooks/useTextFieldLimits'
import { findVisibleCharacterLimitError, firstCharacterLimitMessage } from '../../lib/textFieldLimits'
import FormLabel from '../shared/FormLabel'
import EmployeeAvatar from '../company/EmployeeAvatar'
import FilterableSelect from '../ui/FilterableSelect'
import { SYSTEM_FIELD_OPTIONS } from '../../lib/systemFieldFallback'
import '../company/CompanyShared.css'

function workCenterSelectOptions(rows, currentValue) {
  const seen = new Set()
  const options = []
  for (const row of rows || []) {
    const name = String(row?.name || '').trim()
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    options.push({
      value: name,
      label: row.code ? `${name} (${row.code})` : name,
    })
  }
  const current = String(currentValue || '').trim()
  if (current && !seen.has(current.toLowerCase())) {
    options.unshift({ value: current, label: current })
  }
  return options
}

export default function WorkOrderAssignmentActions({ detail, onUpdated, readOnly = false }) {
  const actions = detail?.assignment_actions || {}
  const canLH = Boolean(actions.can_reassign_as_location_head)
  const canDept = Boolean(actions.can_assign_department_technicians)
  const canClaim = Boolean(actions.can_claim_self)
  const canAssign = canLH || canDept
  const locationId = detail?.assigned_location_id || detail?.assigned_location?.id || null
  const lockedDepartmentId = detail?.assigned_department_id || ''

  const { isOrgAdmin, session, canUpdate } = usePermissions()
  const { user } = useAuth()
  const assignFormId = workOrderFormIdForSource(detail?.source_type)
  const { layout: assignLayout } = useWorkOrderProcessLayout(assignFormId, ['assignment'])
  const assignExtras = useFormFieldValues(assignFormId, detail?.id || null)
  const extrasWithNative = useMemo(
    () => hydrateMasterValues(assignFormId, assignLayout, detail, assignExtras.values),
    [assignFormId, assignLayout, detail, assignExtras.values],
  )
  const hasLayoutAssignment = Boolean(assignLayout?.sections?.length)
  const assignees = detail?.assignees || []
  const hasAssignmentData = Boolean(
    assignees.length
    || detail?.work_center
    || detail?.planned_start_at
    || detail?.planned_end_at
    || detail?.special_instructions
    || detail?.assigned_department_id
    || detail?.priority
  )
  const canAct = canAssign || canClaim
  const viewOnlyBase = readOnly
    || !canAct
    || !canEditWorkOrderContent({ status: detail?.status, isOrgAdmin })

  const [departmentId, setDepartmentId] = useState(lockedDepartmentId)
  const [employeeIds, setEmployeeIds] = useState(
    () => (detail?.assignees || []).map((a) => a.id),
  )
  const [workCenter, setWorkCenter] = useState(detail?.work_center || '')
  const [priority, setPriority] = useState(detail?.priority || 'medium')
  // Starts as the request's Job Nature; Order To may change it while assigning.
  const [jobNature, setJobNature] = useState(detail?.job_nature || '')
  const [plannedStartAt, setPlannedStartAt] = useState(detail?.planned_start_at || '')
  const [plannedEndAt, setPlannedEndAt] = useState(detail?.planned_end_at || '')
  const [assignmentRemarks, setAssignmentRemarks] = useState(detail?.special_instructions || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)
  const { maxLength } = useTextFieldLimits()
  const remarksLimit = maxLength('remarks')

  const assertRemarksLimit = () => {
    const limitError = firstCharacterLimitMessage([
      { key: 'remarks', label: 'Assignment remarks', value: assignmentRemarks },
    ], maxLength) || findVisibleCharacterLimitError(document)
    if (limitError) throw new Error(limitError)
  }

  const assignActors = useMemo(() => resolveFormActors({
    formId: assignFormId,
    isOrgAdmin,
    profileId: user?.id,
    employeeId: session?.employee_id,
    isDepartmentHead: session?.is_department_head,
    employeeDepartmentId: session?.department_id,
    canApproveIncoming: canUpdate('work_request_approve') || canUpdate('work_request_incoming'),
    record: {
      assigned_department_id: detail?.assigned_department_id,
      order_to_department_id: detail?.assigned_department_id,
      order_from_department_id: detail?.work_request?.order_from_department_id || null,
      created_by: detail?.created_by,
      assignees: detail?.assignees,
    },
  }), [
    assignFormId,
    isOrgAdmin,
    user?.id,
    session?.employee_id,
    session?.is_department_head,
    session?.department_id,
    canUpdate,
    detail,
  ])
  const viewOnly = viewOnlyBase || isOrderFromOnlyViewer(assignActors)

  const effectiveDepartmentId = canLH ? departmentId : (lockedDepartmentId || departmentId)

  const { departments, loading: departmentsLoading } = useDepartments(canLH ? locationId : '')
  const { employees, loading: employeesLoading } = useEmployees({
    locationId: locationId || undefined,
    departmentId: effectiveDepartmentId || undefined,
    forAssignment: true,
  })
  // Name list from Masters (same source as resolveWorkCenterChoiceList) — not location-scoped.
  const { options: workCenterRows, loading: workCentersLoading } = useMasterOptions('work_centers')
  const workCenterOptions = useMemo(
    () => workCenterSelectOptions(workCenterRows, workCenter),
    [workCenterRows, workCenter],
  )

  useEffect(() => {
    setDepartmentId(detail?.assigned_department_id || '')
    setEmployeeIds((detail?.assignees || []).map((a) => a.id))
    setWorkCenter(detail?.work_center || '')
    setPriority(detail?.priority || 'medium')
    setJobNature(detail?.job_nature || '')
    setPlannedStartAt(detail?.planned_start_at || '')
    setPlannedEndAt(detail?.planned_end_at || '')
    setAssignmentRemarks(detail?.special_instructions || '')
    setError(null)
    setSuccess(null)
  }, [detail?.id, detail?.assigned_department_id, detail?.assignees, detail?.job_nature])

  const requestForm = useFormLayout(detail?.work_request_id ? 'work_request.create' : '')
  const jobNatureOptions = useMemo(() => jobNatureSelectOptions({
    detailOptions: detail?.job_nature_options,
    layoutOptions: jobNatureFieldOptions(requestForm.layout),
    catalogOptions: jobNatureCatalogOptions(requestForm.catalogFields),
    current: jobNature,
  }), [detail?.job_nature_options, requestForm.layout, requestForm.catalogFields, jobNature])
  // Job Nature lives on the work request, so it only applies to work orders made from one.
  const showJobNature = Boolean(detail?.work_request_id)
  const jobNaturePayload = () => (showJobNature && jobNature ? { job_nature: jobNature } : {})

  const activeDepartments = useMemo(
    () => (departments || []).filter((d) => d.is_active !== false),
    [departments],
  )
  const activeEmployees = useMemo(
    () => (employees || []).filter((e) => e.is_active !== false),
    [employees],
  )
  const technicianOptions = useMemo(() => {
    const byId = new Map()
    for (const emp of [...(assignees || []), ...activeEmployees]) {
      if (emp?.id && !byId.has(emp.id)) byId.set(emp.id, emp)
    }
    return [...byId.values()]
  }, [assignees, activeEmployees])

  if (viewOnly && !hasLayoutAssignment && !hasAssignmentData) return null

  const unclaimedRequest = Boolean(detail?.work_request_id)
    && !(detail?.assignees || []).length
    && ['assigned', 'accepted'].includes(detail?.status)
  const selfStart = canClaim && unclaimedRequest && !canAssign
  const assignRequired = requiredSystemKeys(assignLayout)
  const startMissing = unclaimedRequest && (
    (assignRequired.has('work_center') && !String(workCenter || '').trim())
    || (assignRequired.has('priority') && !priority)
    || (assignRequired.has('planned_start_at') && !plannedStartAt)
    || (assignRequired.has('planned_end_at') && !plannedEndAt)
    || (assignRequired.has('assignment_remarks') && !String(assignmentRemarks || '').trim())
  )

  const handleStart = async () => {
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      assertRemarksLimit()
      const updated = await updateWorkOrderAssignment(detail.id, {
        claim_self: true,
        start: true,
        work_center: workCenter || null,
        priority: priority || null,
        ...jobNaturePayload(),
        planned_start_at: plannedStartAt ? new Date(plannedStartAt).toISOString() : null,
        planned_end_at: plannedEndAt ? new Date(plannedEndAt).toISOString() : null,
        special_instructions: assignmentRemarks || null,
      })
      if (Object.keys(assignExtras.values || {}).length) {
        await assignExtras.save(detail.id)
      }
      setSuccess('Work order started and assigned to you.')
      onUpdated?.(updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleClaim = async () => {
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const updated = await updateWorkOrderAssignment(detail.id, { claim_self: true })
      setSuccess('Work order claimed.')
      onUpdated?.(updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      assertRemarksLimit()
      const payload = {
        assigned_employee_ids: employeeIds,
        work_center: workCenter || null,
        priority: priority || null,
        ...jobNaturePayload(),
        planned_start_at: plannedStartAt ? new Date(plannedStartAt).toISOString() : null,
        planned_end_at: plannedEndAt ? new Date(plannedEndAt).toISOString() : null,
        special_instructions: assignmentRemarks || null,
      }
      if (canLH) {
        payload.assigned_location_id = locationId
        payload.assigned_department_id = departmentId || null
      }
      const updated = await updateWorkOrderAssignment(detail.id, payload)
      if (Object.keys(assignExtras.values || {}).length) {
        await assignExtras.save(detail.id)
      }
      setSuccess('Assignment updated.')
      onUpdated?.(updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const poolHint = detail?.assigned_department_id
    ? 'This work order is in your department pool.'
    : 'This work order is in your location pool.'

  const renderAssigneesReadOnly = (props = {}) => {
    const className = props.className || 'company-form__field'
    const people = assignees.length
      ? assignees
      : activeEmployees.filter((emp) => employeeIds.includes(emp.id))
    return (
      <div key="assignee_ids" className={className}>
        <span className="company-form__label">Technicians</span>
        {people.length ? (
          <div className="wo-assignment-actions__employees wo-assignment-actions__employees--readonly" role="list">
            {people.map((emp) => (
              <div key={emp.id} className="wo-assignment-actions__emp is-selected" role="listitem">
                <EmployeeAvatar employee={emp} size="sm" />
                <span className="wo-assignment-actions__emp-meta">
                  <span className="wo-assignment-actions__emp-name">{emp.name}</span>
                  {(emp.departments?.name || emp.department?.name) && (
                    <span className="wo-assignment-actions__emp-sub">
                      {emp.departments?.name || emp.department?.name}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="wo-assignment-actions__hint">—</p>
        )}
      </div>
    )
  }

  const renderTechnicianPicker = (props = {}) => {
    const className = props.className || 'company-form__field'
    const requiredMark = props.required ? ' *' : ''
    const label = canLH ? 'Employees' : 'Technicians'
    if (viewOnly) return renderAssigneesReadOnly({ ...props, className })
    return (
      <div key="assignee_ids" className={className}>
        <span className="company-form__label">
          {label}
          {employeeIds.length > 0 ? ` (${employeeIds.length} selected)` : ''}
          {requiredMark}
        </span>
        <FilterableSelect
          multiple
          value={employeeIds}
          onChange={setEmployeeIds}
          options={technicianOptions}
          getOptionValue={(emp) => emp.id}
          getOptionLabel={(emp) => emp.name || 'Technician'}
          getOptionSearchLabel={(emp) => [
            emp.name,
            emp.departments?.name || emp.department?.name,
          ].filter(Boolean).join(' ')}
          renderOption={(emp) => {
            const dept = emp.departments?.name || emp.department?.name
            return (
              <span className="wo-assignment-tech-option">
                <EmployeeAvatar employee={emp} size="sm" />
                <span className="wo-assignment-actions__emp-meta">
                  <span className="wo-assignment-actions__emp-name">{emp.name}</span>
                  {dept ? <span className="wo-assignment-actions__emp-sub">{dept}</span> : null}
                </span>
              </span>
            )
          }}
          placeholder={
            employeesLoading
              ? 'Loading…'
              : (technicianOptions.length ? `Select ${label.toLowerCase()}` : `No ${label.toLowerCase()} available`)
          }
          disabled={saving || employeesLoading || !technicianOptions.length}
          required={Boolean(props.required)}
          allowEmpty={false}
        />
      </div>
    )
  }

  const renderAssignmentField = (key, props = {}) => {
    const className = props.className || formFieldClassName(props.field)
    const requiredMark = viewOnly ? '' : (props.required ? ' *' : '')
    const locked = viewOnly || saving || Boolean(props.disabled)
    if (key === 'assignee_ids') {
      if (viewOnly) return renderAssigneesReadOnly({ ...props, className })
      if (!canAssign) return null
      return renderTechnicianPicker({ ...props, className })
    }
    if (key === 'work_center') {
          return (
            <label key={key} className={className}>
              <span className="company-form__label">Work center{requiredMark}</span>
              <FilterableSelect
                className="company-form__input--select"
                value={workCenter}
                onChange={setWorkCenter}
                options={workCenterOptions}
                getOptionValue={(opt) => opt.value}
                getOptionLabel={(opt) => opt.label}
                placeholder={workCentersLoading ? 'Loading…' : 'Select work center'}
                disabled={locked || workCentersLoading}
                required={!viewOnly && Boolean(props.required)}
                allowEmpty={!props.required}
                emptyLabel="Select work center"
              />
            </label>
          )
        }
        if (key === 'job_nature') {
          if (!showJobNature) return null
          return (
            <label key={key} className={className}>
              <span className="company-form__label">Job nature{requiredMark}</span>
              <FilterableSelect
                className="company-form__input--select"
                value={jobNature}
                onChange={setJobNature}
                options={jobNatureOptions}
                getOptionValue={(opt) => opt.value}
                getOptionLabel={(opt) => opt.label}
                placeholder={requestForm.loading ? 'Loading…' : 'Select job nature'}
                disabled={locked || !jobNatureOptions.length || (requestForm.loading && jobNatureOptions.length <= 1)}
                allowEmpty={!jobNature}
                emptyLabel="Select job nature"
              />
            </label>
          )
        }
        if (key === 'priority') {
          return (
            <label key={key} className={className}>
              <span className="company-form__label">Priority{requiredMark}</span>
              <FilterableSelect
                className="company-form__input--select"
                value={priority}
                onChange={setPriority}
                options={SYSTEM_FIELD_OPTIONS.priority}
                getOptionValue={(opt) => opt.value}
                getOptionLabel={(opt) => opt.label}
                disabled={locked}
                allowEmpty={false}
              />
            </label>
          )
        }
        if (key === 'planned_start_at') {
          return (
            <label key={key} className={className}>
              <span className="company-form__label">Planned start{requiredMark}</span>
              <DateField value={plannedStartAt} onChange={setPlannedStartAt} withTime disabled={locked} />
            </label>
          )
        }
        if (key === 'planned_end_at') {
          return (
            <label key={key} className={className}>
              <span className="company-form__label">Planned end{requiredMark}</span>
              <DateField value={plannedEndAt} onChange={setPlannedEndAt} withTime disabled={locked} />
            </label>
          )
        }
        if (key === 'assignment_remarks') {
          return (
            <div key={key} className={className}>
              <FormLabel fieldType="textarea" limit={remarksLimit}>Assignment remarks{requiredMark}</FormLabel>
              <SpellcheckInput
                richText
                multiline
                className="company-form__input company-form__textarea"
                rows={2}
                value={assignmentRemarks}
                onChange={(e) => setAssignmentRemarks(e.target.value)}
                disabled={locked}
                maxLength={remarksLimit}
              />
            </div>
          )
        }
        return null
  }

  const assignmentFields = (
    <WorkOrderProcessLayout
      formId={assignFormId}
      stages={['assignment']}
      extrasValues={extrasWithNative}
      onExtraChange={viewOnly ? () => {} : assignExtras.setFieldValue}
      actors={assignActors}
      currentEmployeeId={session?.employee_id || null}
      disabled={viewOnly || saving}
      renderField={renderAssignmentField}
    />
  )

  if (viewOnly) {
    return (
      <section className="wo-received-detail__section wo-assignment-actions">
        <h3>Assignment</h3>
        <div className="wo-assignment-actions__form">
          {detail?.assigned_department?.name && (
            <div className="company-form__field">
              <span className="company-form__label">Department</span>
              <p className="wo-assignment-actions__readonly-value">{detail.assigned_department.name}</p>
            </div>
          )}
          {hasLayoutAssignment ? assignmentFields : (
            <>
              {renderAssigneesReadOnly()}
              {renderAssignmentField('work_center')}
              {renderAssignmentField('job_nature')}
              {renderAssignmentField('priority')}
              {renderAssignmentField('planned_start_at')}
              {renderAssignmentField('planned_end_at')}
              {renderAssignmentField('assignment_remarks')}
            </>
          )}
        </div>
      </section>
    )
  }

  if (selfStart) {
    return (
      <section className="wo-received-detail__section wo-assignment-actions">
        <h3>Assignment</h3>
        <div className="wo-assignment-actions__form">
          <p className="wo-assignment-actions__hint">
            This work order is unassigned. Fill in the assignment details and start. It will be assigned to you, and you can continue the job.
          </p>
          {hasLayoutAssignment ? assignmentFields : (
            <>
              <label className="company-form__field">
                <span className="company-form__label">Work center</span>
                <FilterableSelect
                  className="company-form__input--select"
                  value={workCenter}
                  onChange={setWorkCenter}
                  options={workCenterOptions}
                  getOptionValue={(opt) => opt.value}
                  getOptionLabel={(opt) => opt.label}
                  placeholder={workCentersLoading ? 'Loading…' : 'Select work center'}
                  disabled={saving || workCentersLoading}
                  allowEmpty
                  emptyLabel="Select work center"
                />
              </label>
              {renderAssignmentField('job_nature', { className: 'company-form__field' })}
              <label className="company-form__field">
                <span className="company-form__label">Priority</span>
                <FilterableSelect
                  className="company-form__input--select"
                  value={priority}
                  onChange={setPriority}
                  options={SYSTEM_FIELD_OPTIONS.priority}
                  getOptionValue={(opt) => opt.value}
                  getOptionLabel={(opt) => opt.label}
                  disabled={saving}
                  allowEmpty={false}
                />
              </label>
              <label className="company-form__field">
                <span className="company-form__label">Planned start</span>
                <DateField value={plannedStartAt} onChange={setPlannedStartAt} withTime disabled={saving} />
              </label>
              <label className="company-form__field">
                <span className="company-form__label">Planned end</span>
                <DateField value={plannedEndAt} onChange={setPlannedEndAt} withTime disabled={saving} />
              </label>
              <div className="company-form__field">
                <FormLabel fieldType="textarea" limit={remarksLimit}>Assignment remarks</FormLabel>
                <SpellcheckInput
                  richText
                  multiline
                  className="company-form__input company-form__textarea"
                  rows={2}
                  value={assignmentRemarks}
                  onChange={(e) => setAssignmentRemarks(e.target.value)}
                  disabled={saving}
                  maxLength={remarksLimit}
                />
              </div>
            </>
          )}
          <button
            type="button"
            className="company-btn company-btn--primary"
            onClick={handleStart}
            disabled={saving || startMissing}
          >
            {saving ? 'Starting…' : 'Start'}
          </button>
        </div>
        {error && <p className="wo-alert wo-alert--error">{error}</p>}
        {success && <p className="wo-alert wo-alert--success">{success}</p>}
      </section>
    )
  }

  return (
    <section className="wo-received-detail__section wo-assignment-actions">
      <h3>{canLH ? 'Assign employees' : canDept ? 'Assign technicians' : 'Claim'}</h3>

      {canAssign && (
        <div className="wo-assignment-actions__form">
          <p className="wo-assignment-actions__hint">
            {unclaimedRequest
              ? 'This work order is unassigned. Assign technicians, or start it yourself.'
              : canLH
                ? 'As Location Head, assign employees at this location, or route to a department.'
                : 'Assign a technician in your department.'}
          </p>

          {canLH && (
            <label className="company-form__field">
              <span className="company-form__label">Department</span>
              <FilterableSelect
                className="company-form__input--select"
                value={departmentId}
                onChange={(next) => {
                  setDepartmentId(next)
                  setEmployeeIds([])
                }}
                options={activeDepartments}
                getOptionValue={(dept) => dept.id}
                getOptionLabel={(dept) => dept.name}
                emptyLabel="All employees at location…"
                placeholder="All employees at location…"
                disabled={saving || departmentsLoading}
              />
            </label>
          )}

          {hasLayoutAssignment ? assignmentFields : (
            <>
              {renderTechnicianPicker()}
              {renderAssignmentField('work_center')}
              {renderAssignmentField('job_nature')}
              {renderAssignmentField('priority')}
              {renderAssignmentField('planned_start_at')}
              {renderAssignmentField('planned_end_at')}
              {renderAssignmentField('assignment_remarks')}
            </>
          )}

          <button
            type="button"
            className="company-btn company-btn--primary"
            onClick={handleSave}
            disabled={saving || (!canLH && employeeIds.length === 0) || startMissing}
          >
            {saving ? 'Saving…' : 'Save assignment'}
          </button>
        </div>
      )}

      {canClaim && (
        <div className="wo-assignment-actions__claim">
          <p className="wo-assignment-actions__hint">
            {unclaimedRequest
              ? canAssign
                ? 'Or pick this work order and start it yourself.'
                : 'Pick this work order to assign it to yourself and start.'
              : canAssign
                ? `${poolHint} You can also claim it for yourself.`
                : `${poolHint} Claim it to assign it to yourself.`}
          </p>
          <button
            type="button"
            className={`company-btn ${canAssign ? 'company-btn--secondary' : 'company-btn--primary'}`}
            onClick={unclaimedRequest ? handleStart : handleClaim}
            disabled={saving || (unclaimedRequest && startMissing)}
          >
            {saving
              ? (unclaimedRequest ? 'Starting…' : 'Claiming…')
              : (unclaimedRequest ? 'Start for me' : 'Claim for me')}
          </button>
        </div>
      )}

      {error && <p className="wo-alert wo-alert--error">{error}</p>}
      {success && <p className="wo-alert wo-alert--success">{success}</p>}
    </section>
  )
}
