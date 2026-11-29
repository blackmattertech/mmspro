/** Fallback progress when a technician has not saved a manual percent. */
export const WORK_ORDER_PROGRESS_BY_STATUS = {
  draft: 0,
  assigned: 10,
  accepted: 20,
  started: 35,
  in_progress: 55,
  waiting_material: 45,
  waiting_shutdown: 45,
  on_hold: 40,
  returned_rework: 25,
  completed: 100,
  verified: 100,
  closed: 100,
}

const FULL_PROGRESS_STATUSES = new Set(['completed', 'verified', 'closed'])

export function isCompletedProgressStatus(status, statuses = []) {
  const key = String(status || '').trim()
  if (!key) return false
  if (FULL_PROGRESS_STATUSES.has(key)) return true
  const def = (statuses || []).find((row) => (row.key || row.value) === key)
  return Boolean(def?.is_terminal)
}

export function progressPercentForStatus(status, statuses = []) {
  const key = String(status || '').trim()
  if (!key) return 0
  if (isCompletedProgressStatus(key, statuses)) return 100
  if (Object.prototype.hasOwnProperty.call(WORK_ORDER_PROGRESS_BY_STATUS, key)) {
    return WORK_ORDER_PROGRESS_BY_STATUS[key]
  }
  const def = (statuses || []).find((row) => (row.key || row.value) === key)
  if (!def) return 0
  const ordered = [...statuses].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const idx = ordered.findIndex((row) => (row.key || row.value) === key)
  if (idx < 0) return 0
  return Math.round((idx / Math.max(ordered.length - 1, 1)) * 90)
}

/**
 * Resolve display/export progress for any work order record.
 * Completed, verified, closed, and terminal org statuses always resolve to 100%
 * regardless of work order origin or earlier partial manual progress.
 */
export function resolveProgressPercent(record, statuses = []) {
  if (isCompletedProgressStatus(record?.status, statuses)) {
    return 100
  }
  if (record?.progress_percent != null && record.progress_percent !== '') {
    const stored = Number(record.progress_percent)
    if (Number.isFinite(stored)) return Math.max(0, Math.min(100, Math.round(stored)))
  }
  return progressPercentForStatus(record?.status, statuses)
}

/**
 * Determine how `progress_percent` should be updated on a work order status transition.
 * Returns `undefined` when existing/explicit `progress_percent` should remain untouched.
 */
export function lifecycleProgressPatchForTransition({
  previousStatus,
  nextStatus,
  existingProgressPercent,
  explicitProgressPercent,
  statuses = [],
} = {}) {
  if (isCompletedProgressStatus(nextStatus, statuses)) {
    if (
      nextStatus === previousStatus
      && explicitProgressPercent === undefined
      && Number(existingProgressPercent) === 100
    ) {
      return undefined
    }
    return 100
  }
  if (!nextStatus || nextStatus === previousStatus) {
    return undefined
  }
  if (nextStatus === 'draft') {
    return 0
  }
  if (
    nextStatus === 'returned_rework'
    && explicitProgressPercent === undefined
    && (isCompletedProgressStatus(previousStatus, statuses) || Number(existingProgressPercent) === 100)
  ) {
    return null
  }
  return undefined
}
