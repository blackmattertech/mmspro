import { looksLikeHtml } from './richText.js'

/**
 * "Add followup" on a work order opens Create Task prefilled from that work order.
 * Everything here is only a *starting value*: the task form keeps every field editable.
 */

const SEPARATOR = ' · '
const ELLIPSIS = '…'

const SOURCE_KEYS = [
  'id',
  'wo_number',
  'created_at',
  'short_description',
  'summary',
  'problem_description',
  'priority',
  'equipment_id',
  'assigned_location_id',
  'assigned_department_id',
]

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function limitOrInfinity(limit) {
  const n = Number(limit)
  return Number.isFinite(n) && n > 0 ? n : Infinity
}

/** Clip to `max` characters, ending in an ellipsis when something was cut. */
export function clipText(text, max) {
  const value = String(text ?? '')
  if (value.length <= max) return value
  if (max <= 1) return value.slice(0, Math.max(max, 0))
  return `${value.slice(0, max - 1).trimEnd()}${ELLIPSIS}`
}

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Rich-text or plain-text → list of single-line, whitespace-collapsed paragraphs. */
function toParagraphs(value) {
  const raw = String(value ?? '')
  if (!raw.trim()) return []
  const text = looksLikeHtml(raw)
    ? decodeEntities(
      raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|li|div|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    )
    : raw
  return text.split(/\r?\n/).map(clean).filter(Boolean)
}

/**
 * Fit paragraphs into a visible-character budget (markup excluded). The save-time
 * check (`characterLimitError`) counts one space between paragraphs, so each
 * paragraph after the first costs `length + 1`. Earlier paragraphs win; the first
 * one that overflows is clipped and the rest dropped.
 */
function fitParagraphs(paragraphs, max) {
  const out = []
  let remaining = max
  for (const paragraph of paragraphs) {
    const cost = out.length ? 1 : 0
    const room = remaining - cost
    if (room <= 0) break
    if (paragraph.length <= room) {
      out.push(paragraph)
      remaining = room - paragraph.length
    } else {
      out.push(clipText(paragraph, room))
      break
    }
  }
  return out
}

function toHtml(paragraphs) {
  return paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')
}

function isoDate(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

/**
 * @param {object} workOrder  work order snapshot (see SOURCE_KEYS)
 * @param {{ title?: number, short?: number, detailed?: number }} [limits]  max visible characters
 */
export function buildWorkOrderFollowUpPrefill(workOrder, limits = {}) {
  const wo = workOrder || {}
  const woNumber = clean(wo.wo_number)
  const problemParagraphs = toParagraphs(wo.problem_description)

  const woShort = clean(wo.short_description) || clean(wo.summary) || problemParagraphs[0] || ''

  const titleMax = limitOrInfinity(limits.title)
  const shortMax = limitOrInfinity(limits.short)
  const detailedMax = limitOrInfinity(limits.detailed)

  // Short Description alone carries the WO number. Title and Detailed Description
  // stay free of it; the linked work order lives in References.
  const shortWithNumber = (() => {
    if (!woNumber) return clipText(woShort, shortMax)
    if (!woShort) return clipText(woNumber, shortMax)
    const prefix = `${woNumber}${SEPARATOR}`
    const room = shortMax - prefix.length
    if (room < 2) return clipText(`${prefix}${woShort}`, shortMax)
    return `${prefix}${clipText(woShort, room)}`
  })()

  const titleText = woShort || 'Follow-up'

  // Detailed Description is required: seed from the WO's own detailed text, or the
  // short description when that is all we have. Never prefix with the WO number.
  const bodyParagraphs = problemParagraphs.length
    ? problemParagraphs
    : (woShort ? [woShort] : ['Follow-up'])
  const detailed = toHtml(fitParagraphs(bodyParagraphs, detailedMax))

  const referenceLabel = clean(wo.short_description) || clean(wo.summary) || woShort || woNumber

  return {
    title: clipText(titleText, titleMax),
    short_description: shortWithNumber,
    detailed_description: detailed,
    start_date: isoDate(wo.created_at),
    location_id: wo.assigned_location_id || '',
    department_id: wo.assigned_department_id || '',
    equipment_id: wo.equipment_id || '',
    priority: clean(wo.priority).toLowerCase(),
    reference: {
      reference_type: 'work_order',
      reference_number: woNumber,
      reference_label: referenceLabel,
      reference_entity_id: wo.id || '',
      reference_entity_type: 'work_order',
    },
  }
}

/** Task priority id whose name matches the work order priority (high/medium/low), or ''. */
export function matchPriorityId(priorities, workOrderPriority) {
  const wanted = clean(workOrderPriority).toLowerCase()
  if (!wanted || !Array.isArray(priorities)) return ''
  return priorities.find((p) => clean(p?.name).toLowerCase() === wanted)?.id || ''
}

/** Router state sent by the work order screen so the task form gets the full snapshot. */
export function followUpNavState(workOrder) {
  const snapshot = {}
  for (const key of SOURCE_KEYS) snapshot[key] = workOrder?.[key] ?? null
  return { followUpFromWorkOrder: snapshot }
}

/**
 * Work order snapshot for the task form: router state when it matches the
 * `work_order_id` in the URL, otherwise whatever the URL params carry (reload /
 * shared link). Returns null when the task is not a work order follow-up.
 */
export function readFollowUpSource(location, searchParams) {
  const id = searchParams?.get('work_order_id') || ''
  if (!id) return null

  const fromState = location?.state?.followUpFromWorkOrder
  if (fromState && String(fromState.id) === id) return fromState

  return {
    id,
    wo_number: searchParams.get('wo_number') || '',
    created_at: searchParams.get('wo_date') || '',
    short_description: searchParams.get('short_description') || '',
    summary: '',
    problem_description: '',
    priority: '',
    equipment_id: searchParams.get('equipment_id') || '',
    assigned_location_id: searchParams.get('location_id') || '',
    assigned_department_id: searchParams.get('department_id') || '',
  }
}
