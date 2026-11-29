import { canonicalPriority } from './manualWorkOrderWizard.js'
import {
  findLayoutFieldByKey,
  layoutUsesNativeField,
  readLayoutBoundValue,
  seedLayoutBoundValues,
} from './layoutBoundValues.js'

const WR_NATIVE_RENDER_KEYS = new Set([
  'request_type',
  'order_from_department_id',
  'order_to_department_id',
  'asset_picker',
  'area_id',
  'equipment_id',
  'short_description',
  'problem_description',
  'job_nature',
  'priority',
  'attachments',
  'breakdown',
  'remarks',
])

const FIELD_HINTS = {
  short_description: ['short_description', 'shortdescription'],
  problem_description: ['problem_description', 'detaileddescription', 'problemdetaileddescription'],
  job_nature: ['job_nature', 'jobnature'],
  priority: ['priority', 'jobpriority'],
  remarks: ['remarks', 'remark'],
}

/**
 * Returns true when OrderedFormLayout delegates `key` to `renderWrField`
 * (which binds directly to WorkRequestCreate's React state).
 */
export function layoutUsesNativeWrField(layout, key) {
  if (!WR_NATIVE_RENDER_KEYS.has(key)) return false
  return layoutUsesNativeField(layout, key)
}

function wrNative(layout, key) {
  return layoutUsesNativeWrField(layout, key)
}

function matchPriorityOptionValue(field, priorityValue) {
  const target = canonicalPriority(priorityValue)
  if (!target) return ''
  const options = Array.isArray(field?.options) ? field.options : []
  for (const opt of options) {
    const candidate = opt && typeof opt === 'object' ? (opt.value ?? opt.label) : opt
    if (canonicalPriority(candidate) === target) {
      return String(candidate)
    }
  }
  return target
}

function readWrText({ hasLayout, layout, layoutValues, key, stateValue }) {
  const value = readLayoutBoundValue({
    hasLayout,
    layout,
    layoutValues,
    key,
    hints: FIELD_HINTS[key] || [],
    stateValue,
    native: wrNative(layout, key),
  })
  return value == null ? '' : String(value)
}

/**
 * Resolve authoritative Work Request field values across both native React state
 * (`system:*` / fallback form) and `OrderedFormLayout` custom/catalog fields (`extras.values`).
 */
export function resolveWorkRequestFormValues({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  stateValues = {},
} = {}) {
  const short_description = readWrText({
    hasLayout,
    layout,
    layoutValues,
    key: 'short_description',
    stateValue: stateValues.shortDescription,
  }).trim()

  const problem_description = readWrText({
    hasLayout,
    layout,
    layoutValues,
    key: 'problem_description',
    stateValue: stateValues.problem,
  }).trim()

  const job_nature = readWrText({
    hasLayout,
    layout,
    layoutValues,
    key: 'job_nature',
    stateValue: stateValues.jobNature,
  }).trim()

  const remarks = readWrText({
    hasLayout,
    layout,
    layoutValues,
    key: 'remarks',
    stateValue: stateValues.remarks,
  }).trim()

  const rawPriority = readWrText({
    hasLayout,
    layout,
    layoutValues,
    key: 'priority',
    stateValue: stateValues.priority,
  })
  const priority = canonicalPriority(rawPriority)
    || canonicalPriority(stateValues.priority)
    || 'medium'

  const is_breakdown = job_nature.toLowerCase() === 'breakdown'

  return {
    short_description,
    problem_description,
    job_nature,
    priority,
    remarks,
    is_breakdown,
  }
}

/**
 * Backfill missing custom/catalog layout field entries from a loaded Work Request row
 * (edit or duplicate) when `org_form_field_values` does not yet have a stored value for
 * those fields. Existing entries in `layoutValues` are never overwritten.
 */
export function seedWorkRequestLayoutValues({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  record = null,
} = {}) {
  if (!record || typeof record !== 'object') return {}
  const recordByKey = {
    short_description: record.short_description,
    problem_description: record.problem_description,
    job_nature: record.job_nature,
    priority: record.priority,
    remarks: record.remarks,
  }
  return seedLayoutBoundValues({
    hasLayout,
    layout,
    layoutValues,
    entries: Object.entries(recordByKey).map(([key, recordValue]) => ({
      key,
      hints: FIELD_HINTS[key] || [],
      recordValue,
      native: wrNative(layout, key),
      mapValue: key === 'priority'
        ? (raw) => {
          const field = findLayoutFieldByKey(layout, key, FIELD_HINTS[key] || [])
          return matchPriorityOptionValue(field, raw)
        }
        : undefined,
    })),
  })
}
