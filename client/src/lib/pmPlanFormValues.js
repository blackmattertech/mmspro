import { canonicalPriority } from './manualWorkOrderWizard.js'
import { layoutUsesNativeField, readLayoutBoundValue, seedLayoutBoundValues } from './layoutBoundValues.js'

/**
 * Plan fields that can be replaced by a custom layout input.
 * Schedule controls stay on the plan form; they are one compound widget.
 */
export const PM_PLAN_BOUND_FIELDS = [
  { key: 'name', hints: ['name', 'pmplanname', 'planname'] },
  { key: 'department_id', hints: ['department_id', 'department'] },
  { key: 'location_id', hints: ['location_id', 'location', 'plantfacility'] },
  { key: 'area_id', hints: ['area_id', 'area'] },
  { key: 'equipment_id', hints: ['equipment_id', 'equipment', 'asset'] },
  { key: 'activity_type_id', hints: ['activity_type_id', 'activitytype', 'maintenanceactivitytype'] },
  { key: 'work_center', hints: ['work_center', 'workcenter'] },
  { key: 'priority', hints: ['priority'] },
  { key: 'status', hints: ['status'] },
  { key: 'checklist_template_id', hints: ['checklist_template_id', 'checklist', 'checklisttemplate'] },
  { key: 'technician_ids', hints: ['technician_ids', 'technicians'] },
]

function fieldIsNative(layout, key) {
  if (layoutUsesNativeField(layout, key)) return true
  if ((key === 'equipment_id' || key === 'area_id') && layoutUsesNativeField(layout, 'asset_picker')) {
    return true
  }
  return false
}

function normalizeTechnicians(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || '')).filter(Boolean)
  const text = String(value ?? '').trim()
  if (!text) return []
  return text.split(',').map((item) => item.trim()).filter(Boolean)
}

/** Overlay custom/catalog layout edits onto the plan form before save and the clone check. */
export function resolvePmPlanBoundFields({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  form = {},
} = {}) {
  const resolved = {}
  for (const field of PM_PLAN_BOUND_FIELDS) {
    resolved[field.key] = readLayoutBoundValue({
      hasLayout,
      layout,
      layoutValues,
      key: field.key,
      hints: field.hints,
      stateValue: form?.[field.key],
      native: fieldIsNative(layout, field.key),
    })
  }
  if (typeof resolved.name === 'string') resolved.name = resolved.name.trim()
  resolved.priority = canonicalPriority(resolved.priority) || canonicalPriority(form?.priority) || form?.priority || 'medium'
  const status = String(resolved.status || '').trim().toLowerCase()
  resolved.status = status === 'active' || status === 'inactive' ? status : (form?.status || resolved.status || 'inactive')
  resolved.technician_ids = normalizeTechnicians(resolved.technician_ids)
  return resolved
}

export function seedPmPlanLayoutValues({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  plan = {},
} = {}) {
  return seedLayoutBoundValues({
    hasLayout,
    layout,
    layoutValues,
    entries: PM_PLAN_BOUND_FIELDS.map((field) => ({
      key: field.key,
      hints: field.hints,
      recordValue: plan?.[field.key],
      native: fieldIsNative(layout, field.key),
    })),
  })
}
