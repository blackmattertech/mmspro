/**
 * Pure rules for editing a work request after it was submitted, and for the
 * activity-timeline lines written when a request or its assignment changes.
 * No database access here so the rules stay easy to test.
 */
import { isBreakdownJobNature } from './jobNatureField.js'
import { plainTextFromRich } from './richText.js'

/** Request statuses a requester may still change while no technician is assigned. */
export const SUBMITTED_EDITABLE_STATUSES = [
  'submitted',
  'pending_approval',
  'need_info',
  'info_provided',
  'approved',
]

function text(value) {
  return String(value ?? '').trim()
}

/**
 * Who may edit a work request, and in which mode.
 * - draft: creator / org admin (unchanged behaviour)
 * - submitted: creator / org admin until the linked work order has an assignee
 */
export function resolveWorkRequestEditMode({
  status,
  requestedBy,
  profileId,
  isOrgAdmin = false,
  assigneeCount = 0,
} = {}) {
  const owner = Boolean(profileId) && requestedBy === profileId
  if (!owner && !isOrgAdmin) {
    return { mode: null, allowed: false, reason: 'Only the requester can edit this work request.' }
  }
  if (status === 'draft') return { mode: 'draft', allowed: true, reason: '' }
  if (!SUBMITTED_EDITABLE_STATUSES.includes(status)) {
    return { mode: null, allowed: false, reason: 'This work request can no longer be edited.' }
  }
  if (Number(assigneeCount) > 0) {
    return {
      mode: null,
      allowed: false,
      reason: 'A technician is already assigned, so this work request can no longer be edited.',
    }
  }
  return { mode: 'submitted', allowed: true, reason: '' }
}

/** Breakdown flag that follows a Job Nature value; keeps `fallback` when none is set. */
export function breakdownFlagForJobNature(jobNature, fallback = false) {
  const value = text(jobNature)
  return value ? isBreakdownJobNature(value) : Boolean(fallback)
}

const CHANGE_LABELS = {
  request_type: 'Request type',
  order_from_department_id: 'Order from',
  order_to_department_id: 'Order to',
  equipment_id: 'Asset',
  short_description: 'Short description',
  problem_description: 'Detailed description',
  job_nature: 'Job nature',
  priority: 'Priority',
  remarks: 'Remarks',
}

function displayValue(value) {
  const out = plainTextFromRich(value)
  return out || 'none'
}

function clip(value, max = 80) {
  const out = displayValue(value)
  return out.length > max ? `${out.slice(0, max - 1)}…` : out
}

/**
 * Field-by-field changes between two states.
 * `before` / `after` hold display-ready strings keyed like CHANGE_LABELS.
 */
export function diffWorkRequestFields(before = {}, after = {}, keys = Object.keys(CHANGE_LABELS)) {
  const changes = []
  for (const key of keys) {
    const from = plainTextFromRich(before[key])
    const to = plainTextFromRich(after[key])
    if (from === to) continue
    changes.push({ key, label: CHANGE_LABELS[key] || key, from: displayValue(from), to: displayValue(to) })
  }
  return changes
}

/** One timeline sentence: "Priority: Low → High; Job nature: A → B". */
export function formatChangeMessage(prefix, changes = []) {
  if (!changes.length) return ''
  const body = changes
    .map((change) => `${change.label}: ${clip(change.from)} → ${clip(change.to)}`)
    .join('; ')
  return `${prefix} ${body}`
}

/**
 * Job Nature / Priority change made while assigning. Returns the changes and
 * the breakdown flag that must be stored on the request and work order.
 */
export function resolveAssignmentNatureChange({
  currentJobNature,
  currentPriority,
  nextJobNature,
  nextPriority,
  currentIsBreakdown = false,
} = {}) {
  const jobNature = nextJobNature === undefined || nextJobNature === null
    ? text(currentJobNature)
    : text(nextJobNature)
  const priority = nextPriority === undefined || nextPriority === null
    ? text(currentPriority)
    : text(nextPriority)
  const isBreakdown = breakdownFlagForJobNature(jobNature, currentIsBreakdown)
  const changes = diffWorkRequestFields(
    { job_nature: currentJobNature, priority: currentPriority },
    { job_nature: jobNature, priority },
    ['job_nature', 'priority'],
  )
  return {
    jobNature: jobNature || null,
    priority,
    isBreakdown,
    breakdownChanged: Boolean(currentIsBreakdown) !== isBreakdown,
    changes,
  }
}
