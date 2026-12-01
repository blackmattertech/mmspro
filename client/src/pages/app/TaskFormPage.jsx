import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useOrg } from '../../hooks/useOrg'
import { usePermissions } from '../../hooks/usePermissions'
import { useTaskMeta } from '../../hooks/useTaskMeta'
import { useDepartments } from '../../hooks/useDepartments'
import { useLocations } from '../../hooks/useLocations'
import { useEmployees } from '../../hooks/useEmployees'
import { useVendors } from '../../hooks/useVendors'
import { useAuth } from '../../hooks/useAuth'
import { useProfile, profileDisplayName } from '../../hooks/useProfile'
import { orgPath } from '../../config/navigation'
import { createTask, getTask, updateTask, getTasksTemplate, bulkUploadTasks } from '../../lib/api-tasks'
import { notifyTabCountsChanged } from '../../lib/tabCountEvents'
import { getEquipment } from '../../lib/api-equipment'
import { getWorkOrderDetail } from '../../lib/api-work-orders'
import { syncTaskAttachments, attachmentsFromTask } from '../../lib/taskAttachmentSync'
import { validateTaskForm, buildTaskPayload } from '../../lib/taskFormSchema'
import { firstCharacterLimitMessage, findVisibleCharacterLimitError } from '../../lib/textFieldLimits'
import { useTextFieldLimits } from '../../hooks/useTextFieldLimits'
import {
  checkCloneChanged,
  readCloneFromId,
  toTaskCloneComparable,
  TASK_CLONE_COMPARE_KEYS,
  TASK_CLONE_UNIQUE_KEYS,
} from '../../lib/workRecordClone'
import {
  buildWorkOrderFollowUpPrefill,
  matchPriorityId,
  readFollowUpSource,
} from '../../lib/workOrderFollowUpPrefill'
import { readTemplateFromId, templateNavState, filesFromTemplateAttachments } from '../../lib/recordTemplates'
import { applyRecordTemplate } from '../../lib/api-record-templates'
import {
  inferWarrantyDocumentContentType,
  isWarrantyImageDocument,
  readFileAsDataUrl,
} from '../../config/warrantyDocuments'
import PageBack from '../../components/shared/PageBack'
import TemplatesButton from '../../components/templates/TemplatesButton'
import TaskForm, { EMPTY_TASK_FORM } from '../../components/tasks/TaskForm'
import {
  useMasterBulkUpload,
  MasterBulkActions,
} from '../../components/company/MasterBulkUpload'
import '../../components/company/CompanyShared.css'
import '../../components/tasks/Tasks.css'

function taskToForm(task) {
  if (!task) return { ...EMPTY_TASK_FORM }
  return {
    task_number: task.task_number || '',
    title: task.title || '',
    short_description: task.short_description || '',
    detailed_description: task.detailed_description || '',
    visibility_type: task.visibility_type || 'self',
    task_type: task.task_type || 'one_time',
    status_id: task.status_id || '',
    priority_id: task.priority_id || '',
    category_id: task.category_id || '',
    vendor_id: task.vendor_id || '',
    start_date: task.start_date || '',
    start_time: task.start_time || '',
    due_date: task.due_date || '',
    due_time: task.due_time || '',
    department_id: task.department_id || '',
    location_id: task.location_id || '',
    assignee_employee_ids: (task.assignees || []).map((a) => a.id),
    tag_ids: (task.tags_list || []).map((t) => t.id),
    reminders: task.task_reminders || [],
    references: (task.task_references || []).length
      ? task.task_references.map((ref) => ({
        reference_type: ref.reference_type,
        reference_number: ref.reference_number || '',
        reference_label: ref.reference_label || '',
        reference_entity_id: ref.reference_entity_id || '',
      }))
      : EMPTY_TASK_FORM.references,
    follow_up_remarks: task.follow_up_remarks || '',
    next_action: task.next_action || '',
    completion_remarks: task.completion_remarks || '',
    recurrence: task.recurrence || EMPTY_TASK_FORM.recurrence,
    attachments: attachmentsFromTask(task),
    removedAttachmentIds: [],
  }
}

/**
 * Duplicate: same fields as edit, minus anything that must not be copied —
 * task number, status, completion remarks, attachments, and reminder row ids.
 */
function taskToCloneForm(task) {
  return {
    ...taskToForm(task),
    task_number: '',
    status_id: '',
    completion_remarks: '',
    reminders: (task?.task_reminders || []).map((reminder) => ({
      reminder_type: reminder.reminder_type,
      custom_minutes_before: reminder.custom_minutes_before ?? null,
    })),
    attachments: [],
    removedAttachmentIds: [],
  }
}

function makePendingAttachmentId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? `pending-${crypto.randomUUID()}`
    : `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

async function pendingAttachmentsFromTemplate(attachments = []) {
  const downloaded = await filesFromTemplateAttachments(attachments)
  const pending = []
  for (const item of downloaded) {
    const file = item.file
    if (!file) continue
    const data = await readFileAsDataUrl(file)
    const content_type = inferWarrantyDocumentContentType(file.name, item.mime_type || file.type)
    pending.push({
      id: makePendingAttachmentId(),
      file_name: file.name,
      content_type,
      file_size: file.size,
      data,
      preview_url: isWarrantyImageDocument(content_type) ? data : null,
      isPending: true,
    })
  }
  return pending
}

function taskFormFromTemplatePayload(payload = {}, attachments = []) {
  return {
    ...EMPTY_TASK_FORM,
    title: payload.title || '',
    short_description: payload.short_description || '',
    detailed_description: payload.detailed_description || '',
    visibility_type: payload.visibility_type || 'self',
    task_type: payload.task_type === 'recurring' ? 'one_time' : (payload.task_type || 'one_time'),
    status_id: '',
    priority_id: payload.priority_id || '',
    category_id: payload.category_id || '',
    vendor_id: payload.vendor_id || '',
    start_date: payload.start_date || '',
    start_time: payload.start_time || '',
    due_date: payload.due_date || '',
    due_time: payload.due_time || '',
    department_id: payload.department_id || '',
    location_id: payload.location_id || '',
    assignee_employee_ids: Array.isArray(payload.assignee_employee_ids)
      ? payload.assignee_employee_ids.map(String)
      : [],
    tag_ids: Array.isArray(payload.tag_ids) ? payload.tag_ids.map(String) : [],
    reminders: Array.isArray(payload.reminder_types)
      ? payload.reminder_types.map((type) => ({ reminder_type: type }))
      : (Array.isArray(payload.reminders) ? payload.reminders : []),
    follow_up_remarks: payload.follow_up_remarks || '',
    next_action: payload.next_action || '',
    completion_remarks: '',
    attachments,
    removedAttachmentIds: [],
  }
}

export default function TaskFormPage() {
  const { taskId } = useParams()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const prefillEquipmentId = searchParams.get('equipment_id') || ''
  // Set when the task is created via "Add followup" on a work order.
  const followUpSource = useMemo(
    () => readFollowUpSource(location, searchParams),
    [location, searchParams],
  )
  const prefillWorkOrderId = followUpSource?.id || ''
  const prefillStartDate = searchParams.get('start_date') || ''
  const isEdit = Boolean(taskId)
  // Set by the Duplicate action on the tasks list.
  const cloneFromId = isEdit ? '' : readCloneFromId(location)
  const templateFromId = isEdit ? '' : readTemplateFromId(location)
  const [cloneSource, setCloneSource] = useState(null)
  const navigate = useNavigate()
  const { org } = useOrg()
  const { user } = useAuth()
  const { employee: profileEmployee, avatarUrl, displayName } = useProfile()
  const { canCreate, canUpdate } = usePermissions()
  const { maxLength, loading: limitsLoading } = useTextFieldLimits()
  const canSave = isEdit ? canUpdate('tasks_followups') : canCreate('tasks_followups')
  const canCreateTasks = canCreate('tasks_followups')
  const {
    activeStatuses,
    activePriorities,
    activeCategories,
    activeTags,
    createTag,
  } = useTaskMeta()
  const { departments } = useDepartments('')
  const { locations } = useLocations()
  const { employees } = useEmployees()
  const { items: vendors } = useVendors()

  const [values, setValues] = useState(() => ({ ...EMPTY_TASK_FORM }))
  const [loading, setLoading] = useState(isEdit || Boolean(cloneFromId) || Boolean(templateFromId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const {
    bulkInputRef,
    bulkBusy,
    bulkProgress,
    bulkError,
    bulkResult,
    handleDownloadTemplate,
    handleBulkFile,
  } = useMasterBulkUpload({
    downloadTemplate: getTasksTemplate,
    upload: bulkUploadTasks,
    defaultFilename: 'tasks-template.xlsx',
  })

  useEffect(() => {
    if (!isEdit || !taskId) return undefined
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const task = await getTask(taskId)
        if (!cancelled) setValues(taskToForm(task))
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [isEdit, taskId])

  useEffect(() => {
    if (!cloneFromId || templateFromId) return undefined
    let cancelled = false
    async function loadSource() {
      setLoading(true)
      setError(null)
      try {
        const task = await getTask(cloneFromId)
        if (cancelled) return
        setCloneSource(task)
        setValues(taskToCloneForm(task))
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadSource()
    return () => { cancelled = true }
  }, [cloneFromId, templateFromId])

  useEffect(() => {
    if (!templateFromId) return undefined
    let cancelled = false
    async function loadTemplate() {
      setLoading(true)
      setError(null)
      try {
        const applied = await applyRecordTemplate(templateFromId)
        if (cancelled) return
        setCloneSource(null)
        const pending = await pendingAttachmentsFromTemplate(applied.attachments || [])
        if (cancelled) return
        setValues(taskFormFromTemplatePayload(applied.payload || {}, pending))
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadTemplate()
    return () => { cancelled = true }
  }, [templateFromId])

  // "Add followup" from a work order: seed title / short / detailed from the WO.
  // Detailed Description is required, so we also fetch the live WO (router state /
  // URL params often omit problem_description) and refresh the seed if the user
  // has not edited it yet. Every field stays editable.
  const followUpAppliedRef = useRef('')
  const followUpFetchedRef = useRef('')
  const followUpSeededDetailedRef = useRef('')
  useEffect(() => {
    if (isEdit || templateFromId || cloneFromId || !followUpSource || limitsLoading) return undefined

    const limits = {
      title: maxLength('title'),
      short: maxLength('short_description'),
      detailed: maxLength('problem_description'),
    }

    const applyPrefill = (source, { replaceSeededDetailed = false } = {}) => {
      const prefill = buildWorkOrderFollowUpPrefill(source, limits)
      setValues((prev) => {
        let detailed = prev.detailed_description
        if (!detailed) {
          detailed = prefill.detailed_description
          followUpSeededDetailedRef.current = prefill.detailed_description
        } else if (
          replaceSeededDetailed
          && prev.detailed_description === followUpSeededDetailedRef.current
        ) {
          detailed = prefill.detailed_description
          followUpSeededDetailedRef.current = prefill.detailed_description
        }
        return {
          ...prev,
          title: prev.title || prefill.title,
          short_description: prev.short_description || prefill.short_description,
          detailed_description: detailed,
          start_date: prev.start_date || prefill.start_date,
          location_id: prev.location_id || prefill.location_id,
          department_id: prev.department_id || prefill.department_id,
          references: prev.references?.some((r) => r.reference_entity_id)
            ? prev.references
            : [prefill.reference],
        }
      })
    }

    if (followUpAppliedRef.current !== followUpSource.id) {
      followUpAppliedRef.current = followUpSource.id
      applyPrefill(followUpSource)
    }

    if (followUpFetchedRef.current === followUpSource.id) return undefined
    followUpFetchedRef.current = followUpSource.id
    let cancelled = false
    getWorkOrderDetail(followUpSource.id)
      .then((row) => {
        if (cancelled || !row) return
        applyPrefill({ ...followUpSource, ...row, id: followUpSource.id }, {
          replaceSeededDetailed: true,
        })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [isEdit, templateFromId, cloneFromId, followUpSource, limitsLoading, maxLength])

  // Priority is matched by name, so it waits for the task priorities to load.
  const followUpPriorityAppliedRef = useRef('')
  useEffect(() => {
    if (isEdit || templateFromId || cloneFromId || !followUpSource?.priority) return
    if (followUpPriorityAppliedRef.current === followUpSource.id) return
    const priorityId = matchPriorityId(activePriorities, followUpSource.priority)
    if (!priorityId) return
    followUpPriorityAppliedRef.current = followUpSource.id
    setValues((prev) => (prev.priority_id ? prev : { ...prev, priority_id: priorityId }))
  }, [isEdit, templateFromId, cloneFromId, followUpSource, activePriorities])

  const followUpLocationId = followUpSource?.assigned_location_id || ''
  const followUpDepartmentId = followUpSource?.assigned_department_id || ''
  useEffect(() => {
    if (isEdit || templateFromId || !prefillEquipmentId) return undefined
    let cancelled = false
    getEquipment(prefillEquipmentId)
      .then((row) => {
        if (cancelled || !row) return
        setValues((prev) => ({
          ...prev,
          // A follow-up is titled from its work order, never from the equipment name.
          title: prev.title || (prefillWorkOrderId ? '' : row.name || ''),
          // Work order assignment wins over the equipment's own location / department.
          location_id: prev.location_id || followUpLocationId || row.location_id || '',
          department_id: prev.department_id || followUpDepartmentId || row.department_id || '',
          references: prefillWorkOrderId
            ? prev.references
            : [{
              reference_type: 'equipment',
              reference_number: row.code || '',
              reference_label: row.name || '',
              reference_entity_id: row.id,
              reference_entity_type: 'equipment',
            }],
        }))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [
    isEdit,
    templateFromId,
    prefillEquipmentId,
    prefillWorkOrderId,
    followUpLocationId,
    followUpDepartmentId,
  ])

  useEffect(() => {
    if (isEdit || templateFromId || !prefillStartDate) return undefined
    setValues((prev) => ({
      ...prev,
      start_date: prev.start_date || prefillStartDate,
    }))
    return undefined
  }, [isEdit, templateFromId, prefillStartDate])

  const currentEmployee = useMemo(() => {
    const fromList = employees.find((e) => e.profile_id === user?.id)
    const base = profileEmployee || fromList
    if (!base) return null

    return {
      ...fromList,
      ...base,
      name: displayName || base.name || fromList?.name,
      photo_signed_url: avatarUrl || base.photo_signed_url || fromList?.photo_signed_url || null,
    }
  }, [employees, user?.id, profileEmployee, avatarUrl, displayName])

  const currentUserName = useMemo(() => {
    if (displayName) return displayName
    if (currentEmployee?.name) return currentEmployee.name
    return profileDisplayName(null, user, currentEmployee)
  }, [displayName, currentEmployee, user])

  const teamMembers = useMemo(() => {
    if (!currentEmployee?.department_id) return employees.filter((e) => e.is_active !== false)
    return employees.filter((e) => (
      e.is_active !== false && e.department_id === currentEmployee.department_id
    ))
  }, [employees, currentEmployee])

  const goBack = () => {
    if (!org?.slug) return
    if (isEdit && taskId) navigate(orgPath(org.slug, `tasks-and-followups/${taskId}`))
    else navigate(orgPath(org.slug, 'tasks-and-followups'))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!canSave) return

    const validation = validateTaskForm(values, { isEdit })
    if (!validation.valid) {
      setError(Object.values(validation.errors)[0])
      return
    }
    const limitError = firstCharacterLimitMessage([
      { key: 'short_description', value: values.short_description },
      { key: 'problem_description', label: 'Detailed description', value: values.detailed_description },
      { key: 'remarks', label: 'Follow-up remarks', value: values.follow_up_remarks },
      { key: 'remarks', label: 'Completion remarks', value: values.completion_remarks },
    ], maxLength) || findVisibleCharacterLimitError(document)
    if (limitError) {
      setError(limitError)
      return
    }
    if (cloneSource) {
      const cloneCheck = checkCloneChanged({
        source: cloneSource,
        next: values,
        toComparable: toTaskCloneComparable,
        uniqueKeys: TASK_CLONE_UNIQUE_KEYS,
        compareKeys: TASK_CLONE_COMPARE_KEYS,
      })
      if (!cloneCheck.ok) {
        setError(cloneCheck.message)
        return
      }
    }

    setSaving(true)
    setError(null)
    try {
      const {
        attachments,
        removedAttachmentIds,
        ...formValues
      } = values

      const taskPayload = buildTaskPayload(formValues, { isEdit })
      if (cloneSource?.id && !isEdit) taskPayload.clone_of_id = cloneSource.id

      let task
      if (isEdit) {
        task = await updateTask(taskId, taskPayload)
      } else {
        task = await createTask(taskPayload)
      }

      await syncTaskAttachments(task.id, attachments, removedAttachmentIds)
      notifyTabCountsChanged('tasks')
      navigate(orgPath(org.slug, `tasks-and-followups/${task.id}`))
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="company-loading">Loading task…</div>
  }

  return (
    <div className="company-page task-form-page">
      <header className="company-page__header">
        <div className="company-page__header-bar">
          <div className="company-page__header-main">
            <PageBack onClick={goBack} label="Tasks & Follow-ups" />
            <h1 className="company-page__title">
              {isEdit
                ? 'Edit Task'
                : (cloneFromId ? 'Duplicate Task' : (templateFromId ? 'Create Task from template' : 'Create Task'))}
            </h1>
            <p className="company-page__subtitle">
              {isEdit
                ? 'Update task details per the Tasks & Follow-ups specification.'
                : 'Create a task with category, assignment, schedule, references, and attachments.'}
            </p>
          </div>
          {!isEdit && canCreateTasks && (
            <div className="company-page__header-actions">
              <TemplatesButton
                moduleKey="tasks_followups"
                disabled={saving || loading}
                onSelect={(row) => {
                  if (!org?.slug) return
                  navigate(orgPath(org.slug, 'tasks-and-followups/create'), {
                    state: templateNavState(row.id),
                    replace: true,
                  })
                }}
              />
              <MasterBulkActions
                onDownload={handleDownloadTemplate}
                bulkBusy={bulkBusy}
                bulkProgress={bulkProgress}
                bulkInputRef={bulkInputRef}
                onFileChange={handleBulkFile}
                title="Import tasks"
                noun="task"
                bulkError={bulkError}
                bulkResult={bulkResult}
              />
            </div>
          )}
        </div>
      </header>
      <div className="company-page__content task-form-page__content">
        <div className="company-panel task-form-page__panel">
          {error && <div className="company-alert" role="alert">{error}</div>}
          <TaskForm
            values={values}
            onChange={setValues}
            statuses={activeStatuses}
            priorities={activePriorities}
            categories={activeCategories}
            tags={activeTags}
            vendors={vendors}
            departments={departments}
            locations={locations}
            teamMembers={teamMembers}
            currentEmployee={currentEmployee}
            currentUserName={currentUserName}
            currentUserAvatar={avatarUrl}
            isEdit={isEdit}
            saving={saving}
            onSubmit={handleSubmit}
            submitLabel={isEdit ? 'Save Changes' : 'Create Task'}
            onCreateTag={createTag}
          />
        </div>
      </div>
    </div>
  )
}
