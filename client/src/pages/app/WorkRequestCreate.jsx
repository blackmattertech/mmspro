import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useOrg } from '../../hooks/useOrg'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuth } from '../../hooks/useAuth'
import { useTextFieldLimits } from '../../hooks/useTextFieldLimits'
import { orgPath } from '../../config/navigation'
import {
  getWorkRequestFormContext,
  getWorkRequest,
  createWorkRequest,
  updateWorkRequestDraft,
} from '../../lib/api-work-requests'
import { notifyTabCountsChanged } from '../../lib/tabCountEvents'
import WorkRequestSectionHead from '../../components/workrequests/WorkRequestSectionHead'
import WorkRequestBreakdownFields from '../../components/workrequests/WorkRequestBreakdownFields'
import WorkRequestAttachmentsField from '../../components/workrequests/WorkRequestAttachmentsField'
import FilterableSelect from '../../components/ui/FilterableSelect'
import SpellcheckInput from '../../components/shared/SpellcheckInput'
import FormLabel from '../../components/shared/FormLabel'
import { firstCharacterLimitMessage } from '../../lib/textFieldLimits'
import { FIELD_HELP_TEXT } from '../../lib/fieldHelpText'

const SHORT_DESCRIPTION_HELP = FIELD_HELP_TEXT.short_description
const PROBLEM_DESCRIPTION_HELP = FIELD_HELP_TEXT.problem_description
import {
  clearBreakdownFieldValues,
  missingRequiredBreakdownFields,
} from '../../lib/workRequestBreakdownFields'
import { departmentsForEmployeeLocation } from '../../lib/departmentLocation'
import { uploadWorkOrderFile } from '../../lib/workOrderAssets'
import { createLocalFileItem, persistFormFileValues, revokeWorkOrderFilePreviews } from '../../lib/workOrderFileValues'
import { createId } from '../../lib/id'
import '../../components/company/CompanyShared.css'
import '../../components/assets/AssetsFields.css'
import '../../components/workorders/WorkOrdersPage.css'
import '../../components/workorders/ManualWorkOrder.css'
import '../../components/workrequests/WorkRequests.css'
import { useFormLayout } from '../../hooks/useFormLayout'
import { useFormFieldValues } from '../../hooks/useFormFieldValues'
import OrderedFormLayout from '../../components/forms/OrderedFormLayout'
import AssetPickerField from '../../components/forms/AssetPickerField'
import ChecklistOptIn from '../../components/forms/ChecklistOptIn'
import { findLayoutField, layoutHasSection, shouldRequire, systemId, parseLayoutId } from '../../lib/formLayoutIds'
import { listMissingRequiredLayoutFields, splitBoundValues } from '../../lib/formFieldSources'
import { useMandatoryFieldAlert } from '../../hooks/useMandatoryFieldAlert'
import {
  resolveWorkRequestFormValues,
  seedWorkRequestLayoutValues,
} from '../../lib/workRequestFormValues'
import { layoutHasOptionRules, isInterDepartmentRequestType, isSameDepartmentRequestType } from '../../lib/formOptionRules'
import { REQUEST_TYPE_OPTIONS } from '../../lib/systemFieldFallback'
import { layoutRequiresChecklist } from '../../lib/formSkips'
import { resolveFormActors, validateRepeatableGroups } from '../../lib/formFillership'
import { isEquipmentMasterField } from '../../lib/equipmentLayoutFields'
import { getEquipment } from '../../lib/api-equipment'
import {
  checkCloneChanged,
  readCloneFromId,
  toWorkRequestCloneComparable,
  WORK_REQUEST_CLONE_COMPARE_KEYS,
  WORK_REQUEST_CLONE_UNIQUE_KEYS,
} from '../../lib/workRecordClone'
import { applyRecordTemplate } from '../../lib/api-record-templates'
import { assetBelongsToDepartment } from '../../lib/workRequestAssetPicker'
import {
  filesFromTemplateAttachments,
  readTemplateFromId,
  templateAssetFieldValues,
  templateOrderToId,
  templateNavState,
} from '../../lib/recordTemplates'
import TemplatesButton from '../../components/templates/TemplatesButton'

function routingFieldValues(layout, { requestType, orderFromId, orderToId }) {
  const patch = {}
  for (const field of layout?.fields || []) {
    if (!field?.id) continue
    const parsed = parseLayoutId(field.id)
    const key = field.bindKey || (parsed.kind === 'system' ? parsed.value : '')
    const label = String(field.label || '')
    if ((key === 'request_type' || /request\s*type/i.test(label)) && requestType) {
      patch[field.id] = requestType
    }
    if ((key === 'order_from_department_id' || /order\s*from/i.test(label)) && orderFromId) {
      patch[field.id] = orderFromId
    }
    if ((key === 'order_to_department_id' || /order\s*to/i.test(label)) && orderToId) {
      patch[field.id] = orderToId
    }
  }
  return patch
}

function departmentSearchLabel(department) {
  return [
    department?.name,
    department?.code,
    department?.location_name,
  ].filter(Boolean).join(' ')
}

function WorkRequestFormActions({
  saving,
  saveMode,
  canSaveDraft,
  canSubmitAssets,
  onCancel,
  onSaveDraft,
  isEdit = false,
  editingSubmitted = false,
  formId = 'wr-create-form',
  className = '',
}) {
  return (
    <div className={`wr-page__header-actions wr-form__actions${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        className="company-btn company-btn--secondary wr-form__btn--ghost"
        onClick={onCancel}
        disabled={saving}
      >
        Cancel
      </button>
      {!editingSubmitted && (
        <button
          type="button"
          className="company-btn company-btn--secondary wr-form__btn--draft"
          onClick={onSaveDraft}
          disabled={saving || !canSaveDraft}
        >
          {saving && saveMode === 'draft' ? 'Saving…' : (isEdit ? 'Save draft' : 'Save as Draft')}
        </button>
      )}
      <button
        type="submit"
        form={formId}
        className="company-btn company-btn--primary"
        disabled={saving || !canSubmitAssets}
      >
        {saving && saveMode === 'submit'
          ? (editingSubmitted ? 'Saving…' : 'Submitting…')
          : (editingSubmitted ? 'Save changes' : (isEdit ? 'Submit work request' : 'Submit'))}
      </button>
    </div>
  )
}

export default function WorkRequestCreate() {
  const navigate = useNavigate()
  const { requestId: editRequestId } = useParams()
  const isEdit = Boolean(editRequestId)
  // A submitted request being edited before any technician is assigned.
  const [editingSubmitted, setEditingSubmitted] = useState(false)
  const [routingLocked, setRoutingLocked] = useState(false)
  const location = useLocation()
  // Set by the Duplicate action on a work request list.
  const cloneFromId = isEdit ? '' : readCloneFromId(location)
  const templateFromId = isEdit ? '' : readTemplateFromId(location)
  const [cloneSource, setCloneSource] = useState(null)
  const [loadedRecord, setLoadedRecord] = useState(null)
  const seededLayoutRecordRef = useRef(null)
  const [searchParams] = useSearchParams()
  const prefillEquipmentId = (cloneFromId || templateFromId) ? '' : (searchParams.get('equipment_id') || '')
  const { org } = useOrg()
  const { user } = useAuth()
  const { isOrgAdmin, session, canUpdate } = usePermissions()
  const { maxLength } = useTextFieldLimits()
  const { layout, catalogFields, isVisible, fieldClass, hasLayout } = useFormLayout('work_request.create', {
    fallbackToDefault: true,
  })
  const checklistRequired = layoutRequiresChecklist(layout)
  const extras = useFormFieldValues('work_request.create', editRequestId || cloneFromId || null)
  const formActors = useMemo(() => resolveFormActors({
    formId: 'work_request.create',
    isOrgAdmin,
    profileId: user?.id,
    employeeId: session?.employee_id,
    isDepartmentHead: session?.is_department_head,
    employeeDepartmentId: session?.department_id,
    canApproveIncoming: canUpdate('work_request_approve') || canUpdate('work_request_incoming'),
    isCreate: !isEdit,
  }), [isOrgAdmin, user?.id, session?.employee_id, session?.is_department_head, session?.department_id, canUpdate, isEdit])
  const showSection = (key) => !layout || layoutHasSection(layout, systemId(key))
  const [ctx, setCtx] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveMode, setSaveMode] = useState(null)
  const [error, setError] = useState(null)
  const {
    invalidFieldIds,
    showMissing,
    clearInvalidField,
    clearAll: clearMandatoryHighlight,
    alertModal,
  } = useMandatoryFieldAlert()

  const [requestType, setRequestType] = useState('inter_department')
  const [checklistOn, setChecklistOn] = useState(false)
  const [checklistId, setChecklistId] = useState('')
  const [orderFromId, setOrderFromId] = useState('')
  const [orderToId, setOrderToId] = useState('')
  const [assetFieldValues, setAssetFieldValues] = useState({})
  const [equipmentId, setEquipmentId] = useState(prefillEquipmentId)
  const [pinnedEquipment, setPinnedEquipment] = useState(null)
  const [shortDescription, setShortDescription] = useState('')
  const [problem, setProblem] = useState('')
  const [jobNature, setJobNature] = useState('')
  const [maintenanceFieldValues, setMaintenanceFieldValues] = useState({})
  const [priority, setPriority] = useState('medium')
  const [remarks, setRemarks] = useState('')
  const [attachmentFiles, setAttachmentFiles] = useState([])
  const attachmentFilesRef = useRef(attachmentFiles)
  attachmentFilesRef.current = attachmentFiles

  const maintenanceSchema = ctx?.maintenance_form_schema || { sections: [] }
  const jobNatureOptions = ctx?.job_natures || []
  // useFormLayout already runs normalizeAssetLayout
  const effectiveLayout = layout
  const resolvedFields = useMemo(
    () => resolveWorkRequestFormValues({
      hasLayout,
      layout: effectiveLayout || layout,
      layoutValues: extras.values,
      stateValues: {
        shortDescription,
        problem,
        jobNature,
        priority,
        remarks,
      },
    }),
    [hasLayout, effectiveLayout, layout, extras.values, shortDescription, problem, jobNature, priority, remarks],
  )
  const isBreakdown = resolvedFields.is_breakdown

  useEffect(() => {
    if (!loadedRecord?.id || !hasLayout || !effectiveLayout || extras.loading) return
    if (seededLayoutRecordRef.current === loadedRecord.id) return
    seededLayoutRecordRef.current = loadedRecord.id
    const patch = seedWorkRequestLayoutValues({
      hasLayout,
      layout: effectiveLayout,
      layoutValues: extras.values,
      record: loadedRecord,
    })
    if (Object.keys(patch).length) {
      extras.setValues((prev) => ({ ...patch, ...(prev || {}) }))
    }
  }, [loadedRecord, hasLayout, effectiveLayout, extras.loading, extras.values, extras.setValues])

  useEffect(() => {
    if (isBreakdown) return
    setMaintenanceFieldValues((prev) => clearBreakdownFieldValues(maintenanceSchema, prev))
  }, [isBreakdown, maintenanceSchema])

  useEffect(() => () => revokeWorkOrderFilePreviews(attachmentFilesRef.current), [])

  const goBack = useCallback(() => {
    if (org?.slug) {
      navigate(orgPath(org.slug, isEdit && !editingSubmitted ? 'work-request/drafts' : 'work-request/my'))
    }
  }, [navigate, org?.slug, isEdit, editingSubmitted])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await getWorkRequestFormContext()
        if (cancelled) return
        setCtx(data)

        if (editRequestId) {
          const draft = await getWorkRequest(editRequestId)
          if (cancelled) return
          const isDraftRecord = draft?.status === 'draft'
          if (isDraftRecord && !draft.can_edit_draft) {
            throw new Error('You do not have permission to edit this draft.')
          }
          if (!isDraftRecord && !draft?.can_edit_request) {
            throw new Error('This work request can no longer be edited. A technician may already be assigned.')
          }
          setEditingSubmitted(!isDraftRecord)
          setRoutingLocked(!isDraftRecord && Boolean(draft.manual_work_order_id))
          setLoadedRecord(draft)
          const draftToId = draft.order_to_department_id || draft.order_to?.id || ''
          const draftEqId = draft.equipment_id || draft.equipment?.id || ''
          setRequestType(draft.request_type || 'inter_department')
          setOrderFromId(draft.order_from_department_id || draft.order_from?.id || '')
          setOrderToId(draftToId)
          assetOriginRef.current = draftEqId ? { equipmentId: draftEqId, departmentId: draftToId } : null
          setEquipmentId(draftEqId)
          setShortDescription(draft.short_description || '')
          setProblem(draft.problem_description || '')
          setJobNature(draft.job_nature || '')
          setPriority(draft.priority || 'medium')
          setRemarks(draft.remarks || '')
          setMaintenanceFieldValues(
            draft.form_field_values && typeof draft.form_field_values === 'object'
              ? draft.form_field_values
              : {},
          )
          setChecklistId(draft.checklist_template_id || '')
          setChecklistOn(Boolean(draft.checklist_template_id))
          setAttachmentFiles(Array.isArray(draft.attachments) ? draft.attachments : [])
        } else if (cloneFromId) {
          // Duplicate: seed from the source request but never carry over its number,
          // status, approvals, requester, or attachments.
          const source = await getWorkRequest(cloneFromId)
          if (cancelled) return
          setCloneSource(source)
          setLoadedRecord(source)
          const defaultFromId = data.order_from_department?.id || data.employee?.department_id || ''
          const sourceToId = source.order_to_department_id || source.order_to?.id || ''
          const sourceEqId = source.equipment_id || source.equipment?.id || ''
          setOrderFromId(
            data.order_from_selectable
              ? (source.order_from_department_id || source.order_from?.id || defaultFromId)
              : defaultFromId,
          )
          setRequestType(source.request_type || 'inter_department')
          setOrderToId(sourceToId)
          setAssetFieldValues({})
          setPinnedEquipment(null)
          assetOriginRef.current = sourceEqId ? { equipmentId: sourceEqId, departmentId: sourceToId } : null
          setEquipmentId(sourceEqId)
          setShortDescription(source.short_description || '')
          setProblem(source.problem_description || '')
          setJobNature(source.job_nature || '')
          setPriority(source.priority || 'medium')
          setRemarks(source.remarks || '')
          setMaintenanceFieldValues(
            source.form_field_values && typeof source.form_field_values === 'object'
              ? { ...source.form_field_values }
              : {},
          )
          setChecklistId(source.checklist_template_id || '')
          setChecklistOn(Boolean(source.checklist_template_id))
          setAttachmentFiles([])
        } else if (templateFromId) {
          const applied = await applyRecordTemplate(templateFromId)
          if (cancelled) return
          const payload = applied.payload || {}
          const defaultFromId = data.order_from_department?.id || data.employee?.department_id || ''
          setCloneSource(null)
          setOrderFromId(
            data.order_from_selectable
              ? (payload.order_from_department_id || defaultFromId)
              : defaultFromId,
          )
          setRequestType(payload.request_type || 'inter_department')
          const templateEquipment = payload.equipment_id
            ? await getEquipment(payload.equipment_id).catch(() => null)
            : null
          if (cancelled) return
          const templateOrderTo = templateOrderToId(payload, templateEquipment)
          setOrderToId(templateOrderTo)
          // Equipment Location and the other asset levels come from the asset itself.
          setAssetFieldValues(templateAssetFieldValues(payload))
          setPinnedEquipment(null)
          setEquipmentId(payload.equipment_id || '')
          assetOriginRef.current = {
            equipmentId: payload.equipment_id || '',
            departmentId: templateOrderTo,
          }
          setShortDescription(payload.short_description || '')
          setProblem(payload.problem_description || '')
          setJobNature(payload.job_nature || '')
          setPriority(payload.priority || 'medium')
          setRemarks(payload.remarks || '')
          const breakdownValues = payload.form_field_values && typeof payload.form_field_values === 'object'
            ? { ...payload.form_field_values }
            : {}
          setMaintenanceFieldValues(breakdownValues)
          const layoutValues = payload.form_values && typeof payload.form_values === 'object'
            ? { ...payload.form_values }
            : {}
          // Layout extras (Equipment Location / catalog) are separate from breakdown JSON.
          extras.setValues(Object.keys(layoutValues).length ? layoutValues : breakdownValues)
          setChecklistId(payload.checklist_template_id || '')
          setChecklistOn(Boolean(payload.checklist_template_id))
          const downloaded = await filesFromTemplateAttachments(applied.attachments || [])
          if (cancelled) return
          const pendingByField = new Map()
          const topLevelFiles = []
          for (const item of downloaded) {
            const local = createLocalFileItem(item.file, item.kind === 'image' ? 'image' : 'file')
            if (item.field_id) {
              const prev = pendingByField.get(item.field_id) || []
              prev.push(local)
              pendingByField.set(item.field_id, prev)
            } else {
              topLevelFiles.push(local)
            }
          }
          if (pendingByField.size) {
            const withFiles = { ...layoutValues }
            for (const [fieldId, files] of pendingByField) {
              withFiles[fieldId] = { files }
            }
            extras.setValues(withFiles)
          }
          setAttachmentFiles(topLevelFiles)
        } else {
          const fromId = data.order_from_department?.id || data.employee?.department_id || ''
          setOrderFromId(fromId)
          if (!prefillEquipmentId) {
            setOrderToId('')
            setRequestType('inter_department')
          }
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [prefillEquipmentId, editRequestId, cloneFromId, templateFromId])

  const allDepartments = ctx?.departments || []
  const scopeLocationId = ctx?.employee?.location_id || null
  // Server flag + client isOrgAdmin: only company/org admins may change Order From.
  const orderFromSelectable = Boolean(ctx?.order_from_selectable) || isOrgAdmin
  const orderFrom = ctx?.order_from_department

  const orderFromOptions = useMemo(() => {
    const list = (orderFromSelectable || !scopeLocationId)
      ? allDepartments
      : departmentsForEmployeeLocation(allDepartments, scopeLocationId)
    const selected = orderFrom?.id
      ? (list.find((department) => department.id === orderFrom.id) ? null : orderFrom)
      : null
    return selected ? [selected, ...list] : list
  }, [allDepartments, orderFrom, orderFromSelectable, scopeLocationId])

  const effectiveOrderFromId = orderFromId || orderFrom?.id
  const orderToLocationId = useMemo(() => {
    const fromDept = orderFromOptions.find((department) => department.id === effectiveOrderFromId)
      || allDepartments.find((department) => department.id === effectiveOrderFromId)
    if (fromDept?.all_locations) return scopeLocationId
    return fromDept?.location_id || scopeLocationId
  }, [allDepartments, effectiveOrderFromId, orderFromOptions, scopeLocationId])

  const departmentOptions = useMemo(() => {
    let list = !orderToLocationId
      ? allDepartments
      : departmentsForEmployeeLocation(allDepartments, orderToLocationId)
    if (isInterDepartmentRequestType(requestType) && effectiveOrderFromId) {
      list = list.filter((department) => department.id !== effectiveOrderFromId)
    }
    const pinnedDeptId = pinnedEquipment?.department_id
    if (
      pinnedDeptId
      && pinnedDeptId !== effectiveOrderFromId
      && !list.some((department) => department.id === pinnedDeptId)
    ) {
      const match = allDepartments.find((department) => department.id === pinnedDeptId)
      const extra = match || {
        id: pinnedDeptId,
        name: pinnedEquipment.departments?.name || 'Department',
        location_id: pinnedEquipment.location_id || null,
      }
      list = [extra, ...list]
    }
    return list
  }, [allDepartments, effectiveOrderFromId, orderToLocationId, pinnedEquipment, requestType])

  const layoutMasterValues = useMemo(() => {
    const next = {}
    for (const field of effectiveLayout?.fields || []) {
      if (!field?.id) continue
      const parsed = parseLayoutId(field.id)
      if (parsed.kind !== 'master' && parsed.kind !== 'field') continue
      if (extras.values[field.id] != null && extras.values[field.id] !== '') {
        next[field.id] = extras.values[field.id]
      }
      const bind = field.bindKey || ''
      const label = String(field.label || '')
      if ((bind === 'request_type' || /request\s*type/i.test(label)) && requestType) {
        next[field.id] = requestType
      }
      if (
        (bind === 'order_from_department_id' || /order\s*from/i.test(label))
        && effectiveOrderFromId
      ) {
        next[field.id] = effectiveOrderFromId
      }
      if ((bind === 'order_to_department_id' || /order\s*to/i.test(label)) && orderToId) {
        next[field.id] = orderToId
      }
      if ((bind === 'equipment_id' || isEquipmentMasterField(field)) && equipmentId) {
        next[field.id] = equipmentId
      }
      if (parsed.kind === 'master' && parsed.value === 'locations' && pinnedEquipment?.location_id) {
        next[field.id] = pinnedEquipment.location_id
      }
      if (parsed.kind === 'master' && parsed.value === 'areas' && pinnedEquipment?.area_id) {
        next[field.id] = pinnedEquipment.area_id
      }
    }
    return next
  }, [extras.values, effectiveLayout, requestType, effectiveOrderFromId, orderToId, equipmentId, pinnedEquipment])

  const effectiveOrderFromName = useMemo(() => {
    return orderFromOptions.find((d) => d.id === effectiveOrderFromId)?.name
      || orderFrom?.name
      || '—'
  }, [effectiveOrderFromId, orderFrom?.name, orderFromOptions])

  const useLayoutOptionRules = hasLayout && layoutHasOptionRules(effectiveLayout || layout)
  const lockOrderTo = !useLayoutOptionRules
    && isSameDepartmentRequestType(requestType)

  useEffect(() => {
    if (!ctx || !effectiveOrderFromId) return
    if (lockOrderTo) {
      setOrderToId(effectiveOrderFromId)
    }
  }, [ctx, lockOrderTo, effectiveOrderFromId, requestType])

  useEffect(() => {
    if (lockOrderTo || !orderToId || !departmentOptions.length) return
    if (pinnedEquipment?.department_id && orderToId === pinnedEquipment.department_id) return
    if (!departmentOptions.some((department) => department.id === orderToId)) {
      setOrderToId('')
    }
  }, [departmentOptions, lockOrderTo, orderToId, pinnedEquipment])

  useEffect(() => {
    if (!prefillEquipmentId) return undefined
    let cancelled = false
    getEquipment(prefillEquipmentId)
      .then((row) => {
        if (!cancelled && row) setPinnedEquipment(row)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [prefillEquipmentId])

  useEffect(() => {
    if (!pinnedEquipment || !ctx) return
    const fromId = orderFromId || ctx.order_from_department?.id || ctx.employee?.department_id || ''
    const toId = pinnedEquipment.department_id || ''
    if (!toId) return
    if (fromId && toId === fromId) setRequestType('intra_department')
    setOrderToId((current) => current || toId)
    if (pinnedEquipment.id) {
      setEquipmentId((current) => current || pinnedEquipment.id)
    }
  }, [pinnedEquipment, ctx, orderFromId])

  const previousOrderToId = useRef('')
  // Department the current asset was chosen for (template or picker).
  const assetOriginRef = useRef(null)

  useEffect(() => {
    const previous = previousOrderToId.current
    previousOrderToId.current = orderToId
    if (!previous || previous === orderToId) return
    if (assetBelongsToDepartment(assetOriginRef.current, equipmentId, orderToId)) return
    setAssetFieldValues({})
    setEquipmentId('')
    setPinnedEquipment(null)
  }, [orderToId])

  const assetRequired = shouldRequire(effectiveLayout || layout, systemId('asset_picker'), true)
  const canSubmitAssets = useMemo(() => {
    if (hasLayout && !assetRequired) return true
    return Boolean(equipmentId)
  }, [assetRequired, equipmentId, hasLayout])

  const canSaveDraft = hasLayout
    ? true
    : Boolean(orderToId && effectiveOrderFromId)

  const buildPayload = useCallback(
    (saveAs, attachments = []) => ({
      save_as: saveAs,
      request_type: requestType,
      order_from_department_id: effectiveOrderFromId || null,
      order_to_department_id: orderToId,
      equipment_id: equipmentId || null,
      short_description: shortDescription,
      problem_description: problem,
      job_nature: jobNature || null,
      is_breakdown: String(jobNature || '').trim().toLowerCase() === 'breakdown',
      priority,
      remarks,
      attachments,
      form_field_values: maintenanceFieldValues,
    }),
    [
      effectiveOrderFromId,
      equipmentId,
      jobNature,
      maintenanceFieldValues,
      orderToId,
      priority,
      problem,
      remarks,
      shortDescription,
      requestType,
    ],
  )

  const persist = useCallback(
    async (saveAs) => {
      const formLayout = effectiveLayout || layout
      const currentFields = resolveWorkRequestFormValues({
        hasLayout,
        layout: formLayout,
        layoutValues: extras.values,
        stateValues: {
          shortDescription,
          problem,
          jobNature,
          priority,
          remarks,
        },
      })
      const { native, extras: extraValues } = splitBoundValues(
        'work_request.create',
        extras.values,
        formLayout,
      )
      const fromId = effectiveOrderFromId || native.order_from_department_id || null
      const toId = orderToId || native.order_to_department_id || null
      if (saveAs === 'submit') {
        if (checklistRequired && !checklistId) {
          setError('Select a checklist.')
          return
        }
        const limitError = firstCharacterLimitMessage([
          { key: 'short_description', label: 'Short description', value: currentFields.short_description },
          { key: 'problem_description', label: 'Detailed description', value: currentFields.problem_description },
          { key: 'remarks', label: 'Remark', value: currentFields.remarks },
        ], maxLength)
        if (limitError) {
          setError(limitError)
          return
        }
        if (hasLayout) {
          const missing = listMissingRequiredLayoutFields(formLayout, {
            systemValues: {
              request_type: requestType,
              order_from_department_id: fromId,
              order_to_department_id: toId,
              asset_picker: equipmentId || native.equipment_id,
              short_description: currentFields.short_description,
              problem_description: currentFields.problem_description,
              job_nature: currentFields.job_nature,
              priority: currentFields.priority,
              remarks: currentFields.remarks,
              attachments: attachmentFiles,
              breakdown: currentFields.is_breakdown ? maintenanceFieldValues : true,
            },
            masterValues: extras.values,
            catalogValues: extras.values,
          })
          if (missing.length) {
            showMissing(missing)
            return
          }
          const groupErrors = validateRepeatableGroups(formLayout, extras.values, {
            actors: formActors,
          })
          if (groupErrors.length) {
            setError(groupErrors.join('\n'))
            return
          }
        } else {
          const fallbackMissing = []
          if (!currentFields.short_description) fallbackMissing.push({ id: 'short_description', label: 'Short description' })
          if (!currentFields.problem_description) fallbackMissing.push({ id: 'problem_description', label: 'Detailed description' })
          if (jobNatureOptions.length && !currentFields.job_nature) fallbackMissing.push({ id: 'job_nature', label: 'Job nature' })
          if (!equipmentId) fallbackMissing.push({ id: 'asset_picker', label: 'Asset' })
          if (fallbackMissing.length) {
            showMissing(fallbackMissing)
            return
          }
        }
        if (isInterDepartmentRequestType(requestType) && toId && fromId && toId === fromId) {
          setError('Inter-department requests must select a different Order To department.')
          return
        }
        const missingBreakdown = missingRequiredBreakdownFields(
          maintenanceSchema,
          currentFields.is_breakdown,
          maintenanceFieldValues,
        )
        if ((!hasLayout || isVisible('breakdown')) && missingBreakdown.length) {
          showMissing(
            missingBreakdown.map((label) => ({ id: label, label: `Breakdown: ${label}` })),
          )
          return
        }
      }
      if (!hasLayout) {
        if (!orderToId) {
          showMissing([{ id: 'order_to_department_id', label: 'Order to' }])
          return
        }
        if (!effectiveOrderFromId) {
          showMissing([{ id: 'order_from_department_id', label: 'Order from' }])
          return
        }
      }
      clearMandatoryHighlight()
      if (cloneSource) {
        const cloneCheck = checkCloneChanged({
          source: cloneSource,
          next: {
            short_description: currentFields.short_description,
            problem_description: currentFields.problem_description,
            request_type: requestType || native.request_type || 'inter_department',
            order_to_department_id: toId,
            equipment_id: equipmentId || native.equipment_id || null,
            job_nature: currentFields.job_nature,
            priority: currentFields.priority,
            remarks: currentFields.remarks,
            checklist_template_id: (checklistRequired || checklistOn) ? (checklistId || null) : null,
          },
          toComparable: toWorkRequestCloneComparable,
          uniqueKeys: WORK_REQUEST_CLONE_UNIQUE_KEYS,
          compareKeys: WORK_REQUEST_CLONE_COMPARE_KEYS,
        })
        if (!cloneCheck.ok) {
          setError(cloneCheck.message)
          return
        }
      }
      setSaving(true)
      setSaveMode(saveAs)
      setError(null)
      try {
        const storageKey = editRequestId || createId()
        const uploaded = []
        for (const item of attachmentFiles) {
          if (item?.path && !(item?.file instanceof File)) {
            uploaded.push(item)
            continue
          }
          const file = item?.file instanceof File ? item.file : item
          const meta = await uploadWorkOrderFile(
            org.id,
            `work-requests/${storageKey}`,
            'attachments',
            file,
            'file',
          )
          uploaded.push(meta)
        }
        const payload = {
          ...buildPayload(saveAs, uploaded),
          short_description: currentFields.short_description,
          problem_description: currentFields.problem_description,
          job_nature: currentFields.job_nature || null,
          is_breakdown: currentFields.is_breakdown,
          priority: currentFields.priority,
          remarks: currentFields.remarks,
          equipment_id: equipmentId || native.equipment_id || null,
          order_from_department_id: fromId,
          order_to_department_id: toId,
          request_type: requestType || native.request_type || 'inter_department',
          checklist_template_id: (checklistRequired || checklistOn) ? (checklistId || null) : null,
          ...(cloneSource?.id ? { clone_of_id: cloneSource.id } : {}),
        }
        const saved = isEdit
          ? await updateWorkRequestDraft(editRequestId, payload)
          : await createWorkRequest(payload)
        if (saved?.id) {
          const uploadedExtras = await persistFormFileValues(org.id, saved.id, extraValues, 'work-requests')
          await extras.save(saved.id, {
            ...uploadedExtras,
            ...routingFieldValues(effectiveLayout || layout, {
              requestType: requestType || native.request_type,
              orderFromId: fromId,
              orderToId: toId,
            }),
          })
        }
        if (org?.slug) {
          const message = saveAs === 'draft'
            ? (isEdit ? 'Draft updated.' : 'Work request saved as draft.')
            : (editingSubmitted ? 'Work request updated.' : 'Work request submitted successfully.')
          notifyTabCountsChanged('work_requests')
          if (saveAs === 'submit') notifyTabCountsChanged('work_orders')
          const segment = saveAs === 'draft' ? 'work-request/drafts' : 'work-request/my'
          navigate(orgPath(org.slug, segment), { state: { success: message } })
        }
      } catch (err) {
        setError(err.message)
      } finally {
        setSaving(false)
        setSaveMode(null)
      }
    },
    [
      attachmentFiles,
      checklistId,
      checklistOn,
      checklistRequired,
      buildPayload,
      cloneSource,
      editRequestId,
      editingSubmitted,
      effectiveOrderFromId,
      equipmentId,
      extras,
      formActors,
      hasLayout,
      isBreakdown,
      isEdit,
      isVisible,
      jobNature,
      jobNatureOptions.length,
      layout,
      effectiveLayout,
      maintenanceFieldValues,
      maintenanceSchema,
      maxLength,
      navigate,
      orderToId,
      org?.id,
      org?.slug,
      priority,
      problem,
      remarks,
      requestType,
      shortDescription,
      showMissing,
      clearMandatoryHighlight,
    ],
  )

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault()
      persist('submit')
    },
    [persist],
  )

  const handleSaveDraft = useCallback(() => {
    persist('draft')
  }, [persist])

  if (loading) {
    return <div className="company-loading">Loading...</div>
  }

  if (!ctx) {
    return <div className="wo-alert wo-alert--error">{error || 'Unable to load form.'}</div>
  }

  const mountAssetPicker = ({ className = '', required = false, field } = {}) => (
    <AssetPickerField
      key={field?.id || 'asset_picker'}
      className={className}
      departmentId={orderToId}
      requireDepartment
      catalogSource="work_request"
      searchEnabled
      equipmentId={equipmentId}
      onEquipmentIdChange={(id) => {
        clearInvalidField(field?.id || 'asset_picker')
        clearInvalidField('asset_picker')
        assetOriginRef.current = { equipmentId: id, departmentId: orderToId }
        setEquipmentId(id)
      }}
      fieldValues={assetFieldValues}
      onFieldValuesChange={setAssetFieldValues}
      disabled={saving}
      required={required}
      emptyDepartmentMessage="Select Order to to see assets for that department."
    />
  )

  const renderWrField = (key, meta = {}) => {
    const className = meta.className || fieldClass(key)
    const required = Boolean(meta.required)
    const fieldId = meta.field?.id || systemId(key)
    if (key === 'request_type') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <span className="company-form__label">Request type</span>
          <FilterableSelect
            value={requestType}
            onChange={(type) => {
              setRequestType(type)
              if (isSameDepartmentRequestType(type)) {
                setOrderToId(effectiveOrderFromId || '')
              } else {
                setOrderToId('')
              }
            }}
            options={REQUEST_TYPE_OPTIONS}
            getOptionValue={(t) => t.value}
            getOptionLabel={(t) => t.label}
            placeholder="Select type"
            required={required}
            allowEmpty={!required}
            className="company-form__input--select"
          />
        </label>
      )
    }
    if (key === 'order_from_department_id') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <span className="company-form__label">Order from</span>
          {orderFromSelectable ? (
            <FilterableSelect
              value={orderFromId}
              onChange={(id) => {
                setOrderFromId(id)
                if (lockOrderTo) setOrderToId(id)
                else setOrderToId('')
              }}
              options={orderFromOptions}
              getOptionValue={(d) => d.id}
              getOptionLabel={(d) => d.name}
              getOptionSearchLabel={departmentSearchLabel}
              placeholder="Select Department"
              required={required}
              allowEmpty={!required}
              className="company-form__input--select"
            />
          ) : (
            <div className="wr-form__input-readonly">{effectiveOrderFromName || '—'}</div>
          )}
        </label>
      )
    }
    if (key === 'order_to_department_id') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <span className="company-form__label">Order to</span>
          {lockOrderTo ? (
            <div className="wr-form__input-readonly">{effectiveOrderFromName}</div>
          ) : (
            <FilterableSelect
              value={orderToId}
              onChange={setOrderToId}
              options={departmentOptions}
              getOptionValue={(d) => d.id}
              getOptionLabel={(d) => d.name}
              getOptionSearchLabel={departmentSearchLabel}
              placeholder="Select Department"
              required={required}
              disabled={!effectiveOrderFromId}
              className="company-form__input--select"
            />
          )}
        </label>
      )
    }
    if (key === 'asset_picker' || key === 'area_id' || key === 'equipment_id') {
      return mountAssetPicker({ className, required, field: meta.field })
    }
    if (key === 'short_description') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <FormLabel fieldType="text" limit={maxLength('short_description')}>Short description</FormLabel>
          <SpellcheckInput
            className="company-form__input"
            value={shortDescription}
            onChange={(e) => {
              setError((prev) => (prev ? null : prev))
              setShortDescription(e.target.value)
            }}
            placeholder={SHORT_DESCRIPTION_HELP.placeholder}
            maxLength={maxLength('short_description')}
            required={required}
          />
          <p className="company-form__hint">{SHORT_DESCRIPTION_HELP.hint}</p>
        </label>
      )
    }
    if (key === 'problem_description') {
      const label = meta.field?.label || 'Detailed description'
      return (
        <div key={key} className={className} data-field-id={fieldId}>
          <FormLabel fieldType="textarea" limit={maxLength('problem_description')}>{label}</FormLabel>
          <SpellcheckInput
            richText
            multiline
            className="company-form__input company-form__textarea"
            rows={4}
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder={PROBLEM_DESCRIPTION_HELP.placeholder}
            maxLength={maxLength('problem_description')}
            required={required}
          />
          <p className="company-form__hint">{PROBLEM_DESCRIPTION_HELP.hint}</p>
        </div>
      )
    }
    if (key === 'job_nature') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <span className="company-form__label">Job nature</span>
          <FilterableSelect
            value={jobNature}
            onChange={setJobNature}
            options={jobNatureOptions}
            getOptionValue={(option) => option.value}
            getOptionLabel={(option) => option.label}
            placeholder={jobNatureOptions.length ? 'Select job nature' : 'No job natures configured'}
            emptyLabel="Select job nature…"
            allowEmpty
            disabled={saving || !jobNatureOptions.length}
            className="company-form__input--select"
            required={required}
          />
        </label>
      )
    }
    if (key === 'priority') {
      return (
        <label key={key} className={className} data-field-id={fieldId}>
          <span className="company-form__label">Priority</span>
          <FilterableSelect
            value={priority}
            onChange={setPriority}
            options={ctx.priorities || []}
            getOptionValue={(p) => p.value}
            getOptionLabel={(p) => p.label}
            placeholder="Select priority"
            allowEmpty={!required}
            className="company-form__input--select"
            required={required}
          />
        </label>
      )
    }
    if (key === 'attachments') {
      return (
        <WorkRequestAttachmentsField
          key={key}
          files={attachmentFiles}
          onChange={setAttachmentFiles}
          disabled={saving}
        />
      )
    }
    if (key === 'breakdown') {
      return (
        <WorkRequestBreakdownFields
          key={key}
          schema={maintenanceSchema}
          isBreakdown={isBreakdown}
          values={maintenanceFieldValues}
          onChange={setMaintenanceFieldValues}
          disabled={saving}
        />
      )
    }
    if (key === 'remarks') {
      const label = meta.field?.label || 'Remarks'
      return (
        <div key={key} className={className} data-field-id={fieldId}>
          <FormLabel fieldType="textarea" limit={maxLength('remarks')}>{label}</FormLabel>
          <SpellcheckInput
            richText
            multiline
            className="company-form__input company-form__textarea"
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional additional notes"
            maxLength={maxLength('remarks')}
          />
        </div>
      )
    }
    return null
  }

  return (
    <>
      {error && <div className="wo-alert wo-alert--error" role="alert">{error}</div>}
      {editingSubmitted && (
        <p className="wo-permit__hint" role="note">
          You can edit this request until a technician is assigned.
          {routingLocked ? ' Order from, Order to and the checklist are fixed once the work order exists.' : ''}
        </p>
      )}

      <form id="wr-create-form" className="wo-form wr-create-form" onSubmit={handleSubmit}>
          {hasLayout ? (
            <OrderedFormLayout
              formId="work_request.create"
              layout={effectiveLayout}
              catalogLookup={catalogFields}
              catalogValues={extras.values}
              onCatalogChange={(id, value) => {
                clearInvalidField(id)
                setError((prev) => (prev ? null : prev))
                extras.setFieldValue(id, value)
              }}
              masterValues={layoutMasterValues}
              invalidFieldIds={invalidFieldIds}
              onMasterChange={(id, value) => {
                clearInvalidField(id)
                setError((prev) => (prev ? null : prev))
                const field = findLayoutField(effectiveLayout, id)
                if (field?.bindKey === 'order_from_department_id' && !orderFromSelectable) return
                extras.setFieldValue(id, value)
                if (field?.bindKey === 'order_from_department_id') {
                  setOrderFromId(value || '')
                  if (lockOrderTo) setOrderToId(value || '')
                  else setOrderToId('')
                  return
                }
                if (field?.bindKey === 'order_to_department_id') setOrderToId(value || '')
                if (field?.bindKey === 'equipment_id' || isEquipmentMasterField(field)) {
                  setEquipmentId(value || '')
                }
                if (field?.bindKey === 'request_type') setRequestType(value || 'inter_department')
              }}
              disabled={saving}
              actors={formActors}
              currentEmployeeId={session?.employee_id || null}
              renderField={renderWrField}
              assetPicker={({ className, field, required }) => (
                mountAssetPicker({ className, required: Boolean(required), field })
              )}
              renderSection={(id, children, section) => {
                const nodes = (children || []).filter(Boolean)
                if (!nodes.length) return null
                return (
                  <section key={id} className="wr-form-section" aria-labelledby={`${id}-title`}>
                    {section.label ? (
                      <header className="wr-form-section__head" id={`${id}-title`}>
                        <h3 className="wr-form-section__title">{section.label}</h3>
                        {section.badge}
                      </header>
                    ) : null}
                    <div className="wr-form-section__body">
                      <div className="company-form__grid company-form__grid--12">{nodes}</div>
                    </div>
                  </section>
                )
              }}
            />
          ) : (
          <>
          {showSection('wr_request') && (
          <section className="wo-section" aria-labelledby="wr-section-request">
            <WorkRequestSectionHead
              id="wr-section-request"
              title="Request information"
              description="Type and department routing"
            />
            <div className="wo-section__body">
              <div className="company-form__grid">
                {isVisible('request_type') && (
                <label className={fieldClass('request_type')}>
                  <span className="company-form__label">Request type</span>
                  <FilterableSelect
                    value={requestType}
                    onChange={(type) => {
                      setRequestType(type)
                      if (isSameDepartmentRequestType(type)) {
                        setOrderToId(effectiveOrderFromId || '')
                      } else {
                        setOrderToId('')
                      }
                    }}
                    options={REQUEST_TYPE_OPTIONS}
                    getOptionValue={(t) => t.value}
                    getOptionLabel={(t) => t.label}
                    placeholder="Select type"
                    required
                    allowEmpty={false}
                    className="company-form__input--select"
                  />
                </label>
                )}
                {isVisible('order_from_department_id') && (
                <label className={fieldClass('order_from_department_id')}>
                  <span className="company-form__label">Order from</span>
                  {orderFromSelectable ? (
                    <FilterableSelect
                      value={orderFromId}
                      onChange={(id) => {
                        setOrderFromId(id)
                        if (lockOrderTo) setOrderToId(id)
                        else setOrderToId('')
                      }}
                      options={orderFromOptions}
                      getOptionValue={(d) => d.id}
                      getOptionLabel={(d) => d.name}
                      getOptionSearchLabel={departmentSearchLabel}
                      placeholder="Select Department"
                      required
                      allowEmpty={false}
                      className="company-form__input--select"
                    />
                  ) : (
                    <div className="wr-form__input-readonly">{effectiveOrderFromName || '—'}</div>
                  )}
                </label>
                )}
                {isVisible('order_to_department_id') && (
                <label className={fieldClass('order_to_department_id')}>
                  <span className="company-form__label">Order to</span>
                  {lockOrderTo ? (
                    <div className="wr-form__input-readonly">{effectiveOrderFromName}</div>
                  ) : (
                    <FilterableSelect
                      value={orderToId}
                      onChange={setOrderToId}
                      options={departmentOptions}
                      getOptionValue={(d) => d.id}
                      getOptionLabel={(d) => d.name}
                      getOptionSearchLabel={departmentSearchLabel}
                      placeholder="Select Department"
                      required
                      disabled={!effectiveOrderFromId}
                      className="company-form__input--select"
                    />
                  )}
                </label>
                )}
              </div>
            </div>
          </section>
          )}

          {showSection('wr_asset') && (
          <section className="wo-section" aria-labelledby="wr-section-asset">
            <WorkRequestSectionHead
              id="wr-section-asset"
              title="Asset information"
            />
            <div className="wo-section__body">
              {mountAssetPicker({ required: true })}
            </div>
          </section>
          )}

          {showSection('wr_details') && (
          <section className="wo-section" aria-labelledby="wr-section-maintenance">
            <WorkRequestSectionHead
              id="wr-section-maintenance"
              title="Maintenance information"
              description="Short summary, problem details, priority, and notes"
            />
            <div className="wo-section__body">
              <div className="company-form__grid">
                {isVisible('short_description') && (
                <label className={fieldClass('short_description', 'company-form__field--full')}>
                  <FormLabel fieldType="text" limit={maxLength('short_description')}>Short description</FormLabel>
                  <SpellcheckInput
                    className="company-form__input"
                    value={shortDescription}
                    onChange={(e) => {
                      setError((prev) => (prev ? null : prev))
                      setShortDescription(e.target.value)
                    }}
                    placeholder={SHORT_DESCRIPTION_HELP.placeholder}
                    maxLength={maxLength('short_description')}
                  />
                  <p className="company-form__hint">{SHORT_DESCRIPTION_HELP.hint}</p>
                </label>
                )}
                {isVisible('problem_description') && (
                <div className={fieldClass('problem_description', 'company-form__field--full')}>
                  <FormLabel fieldType="textarea" limit={maxLength('problem_description')}>Detailed description</FormLabel>
                  <SpellcheckInput
                    richText
                    multiline
                    className="company-form__input company-form__textarea"
                    rows={4}
                    value={problem}
                    onChange={(e) => setProblem(e.target.value)}
                    placeholder={PROBLEM_DESCRIPTION_HELP.placeholder}
                    maxLength={maxLength('problem_description')}
                  />
                  <p className="company-form__hint">{PROBLEM_DESCRIPTION_HELP.hint}</p>
                </div>
                )}
                <div className="wr-form__meta-row">
                  {isVisible('job_nature') && (
                  <label className={fieldClass('job_nature')}>
                    <span className="company-form__label">Job nature</span>
                    <FilterableSelect
                      value={jobNature}
                      onChange={setJobNature}
                      options={jobNatureOptions}
                      getOptionValue={(option) => option.value}
                      getOptionLabel={(option) => option.label}
                      placeholder={jobNatureOptions.length ? 'Select job nature' : 'No job natures configured'}
                      emptyLabel="Select job nature…"
                      allowEmpty
                      disabled={saving || !jobNatureOptions.length}
                      className="company-form__input--select"
                    />
                  </label>
                  )}
                  {isVisible('priority') && (
                  <label className={fieldClass('priority')}>
                    <span className="company-form__label">Priority</span>
                    <FilterableSelect
                      value={priority}
                      onChange={setPriority}
                      options={ctx.priorities || []}
                      getOptionValue={(p) => p.value}
                      getOptionLabel={(p) => p.label}
                      placeholder="Select priority"
                      allowEmpty={false}
                      className="company-form__input--select"
                    />
                  </label>
                  )}
                  {showSection('wr_attachments') && isVisible('attachments') && (
                  <WorkRequestAttachmentsField
                    files={attachmentFiles}
                    onChange={setAttachmentFiles}
                    disabled={saving}
                  />
                  )}
                </div>
                {showSection('wr_breakdown') && (
                <WorkRequestBreakdownFields
                  schema={maintenanceSchema}
                  isBreakdown={isBreakdown}
                  values={maintenanceFieldValues}
                  onChange={setMaintenanceFieldValues}
                  disabled={saving}
                />
                )}
                {isVisible('remarks') && (
                <div className={fieldClass('remarks', 'company-form__field--full')}>
                  <FormLabel fieldType="textarea" limit={maxLength('remarks')}>Remarks</FormLabel>
                  <SpellcheckInput
                    richText
                    multiline
                    className="company-form__input company-form__textarea"
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional additional notes"
                    maxLength={maxLength('remarks')}
                  />
                </div>
                )}
              </div>
            </div>
          </section>
          )}
          </>
          )}
          <ChecklistOptIn
            formId="work_request.create"
            moduleKey="work_request"
            required={checklistRequired}
            enabled={checklistRequired || checklistOn}
            onEnabledChange={setChecklistOn}
            templateId={checklistId}
            onTemplateChange={setChecklistId}
            disabled={saving}
          />
          <WorkRequestFormActions
            saving={saving}
            saveMode={saveMode}
            canSaveDraft={canSaveDraft}
            canSubmitAssets={canSubmitAssets}
            isEdit={isEdit}
            editingSubmitted={editingSubmitted}
            onCancel={goBack}
            onSaveDraft={handleSaveDraft}
            className="wr-form__actions--in-form"
          />
        </form>
      {alertModal}
    </>
  )
}
