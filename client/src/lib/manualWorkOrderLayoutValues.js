import { canonicalPriority } from './manualWorkOrderWizard.js'
import { readLayoutBoundValue, seedLayoutBoundValues } from './layoutBoundValues.js'

/**
 * Manual work order text fields are stored in extras.values.
 * renderField returns null for them, so OrderedFormLayout writes the system,
 * custom, and catalog inputs there. They are not React state.
 */
const TEXT_FIELDS = [
  { key: 'short_description', hints: ['short_description', 'shortdescription'], recordKeys: ['short_description', 'shortDescription'] },
  { key: 'problem_description', hints: ['problem_description', 'detaileddescription'], recordKeys: ['problem_description', 'problemDescription'] },
  { key: 'priority', hints: ['priority', 'jobpriority'], recordKeys: ['priority'] },
  { key: 'vendor_id', hints: ['vendor_id', 'vendor'], recordKeys: ['vendor_id', 'vendorId'] },
  { key: 'vendor_expense', hints: ['vendor_expense', 'vendorexpences', 'vendorexpenses'], recordKeys: ['vendor_expense', 'vendorExpense'] },
  { key: 'labour_count', hints: ['labour_count', 'labourcount'], recordKeys: ['labour_count', 'labourCount'] },
  { key: 'work_start_at', hints: ['work_start_at', 'startdatetime', 'startdate'], recordKeys: ['work_start_at', 'workStartAt'], stateKey: 'workStartAt' },
  { key: 'work_end_at', hints: ['work_end_at', 'enddatetime', 'enddate'], recordKeys: ['work_end_at', 'workEndAt'], stateKey: 'workEndAt' },
  { key: 'job_description', hints: ['job_description', 'detailedjobdescription'], recordKeys: ['job_description', 'jobDescription'] },
  { key: 'root_cause', hints: ['root_cause', 'rootcauseanalysis'], recordKeys: ['root_cause', 'rootCause'] },
  { key: 'action_taken', hints: ['action_taken', 'actiontaken'], recordKeys: ['action_taken', 'actionTaken'] },
  { key: 'special_tools_used', hints: ['special_tools_used', 'specialtoolsused'], recordKeys: ['special_tools_used', 'specialToolsUsed'] },
  { key: 'safety_precautions', hints: ['safety_precautions', 'safetyprecautiontaken'], recordKeys: ['safety_precautions', 'safetyPrecautions'] },
  { key: 'lessons_learned', hints: ['lessons_learned', 'specialnotes'], recordKeys: ['lessons_learned', 'lessonsLearned'] },
  { key: 'execution_remarks', hints: ['execution_remarks', 'remarks', 'remark'], recordKeys: ['execution_remarks', 'executionRemarks'] },
  { key: 'job_nature', hints: ['job_nature', 'jobnature'], recordKeys: ['job_nature', 'jobNature'] },
]

function recordValue(record, keys) {
  for (const key of keys) {
    if (record?.[key] != null && record[key] !== '') return record[key]
  }
  return ''
}

function asText(value) {
  if (value == null) return ''
  if (Array.isArray(value)) return value.map((item) => String(item ?? '')).filter(Boolean).join(', ')
  return String(value)
}

function readText(layout, layoutValues, field, record, state) {
  const fromState = field.stateKey ? state?.[field.stateKey] : ''
  return asText(readLayoutBoundValue({
    hasLayout: Boolean(layout),
    layout,
    layoutValues,
    key: field.key,
    hints: field.hints,
    stateValue: fromState || recordValue(record, field.recordKeys),
    native: false,
  })).trim()
}

/** Layout values the duplicate check and the create payload must use. */
export function resolveManualWorkOrderLayoutFields({
  layout = null,
  layoutValues = {},
  record = {},
  state = {},
} = {}) {
  const read = (key) => {
    const field = TEXT_FIELDS.find((item) => item.key === key)
    return readText(layout, layoutValues, field, record, state)
  }
  const shortDescription = read('short_description')
  const problemDescription = read('problem_description') || shortDescription
  const priority = canonicalPriority(read('priority')) || 'medium'
  const jobNature = read('job_nature')
  return {
    shortDescription,
    problemDescription,
    priority,
    vendorId: read('vendor_id') || null,
    vendorExpense: read('vendor_expense') || null,
    labourCount: read('labour_count') || null,
    layoutStart: read('work_start_at') || null,
    layoutEnd: read('work_end_at') || null,
    jobDescription: read('job_description') || null,
    rootCause: read('root_cause') || null,
    actionTaken: read('action_taken') || null,
    specialToolsUsed: read('special_tools_used') || null,
    safetyPrecautions: read('safety_precautions') || null,
    lessonsLearned: read('lessons_learned') || null,
    executionRemarks: read('execution_remarks') || null,
    isBreakdown: /breakdown/i.test(jobNature),
  }
}

export function seedManualWorkOrderLayoutValues({
  layout = null,
  layoutValues = {},
  record = {},
} = {}) {
  return seedLayoutBoundValues({
    hasLayout: Boolean(layout),
    layout,
    layoutValues,
    entries: TEXT_FIELDS.map((field) => ({
      key: field.key,
      hints: field.hints,
      recordValue: recordValue(record, field.recordKeys),
      native: false,
    })),
  })
}
