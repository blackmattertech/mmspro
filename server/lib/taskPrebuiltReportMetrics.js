/** Pure KPI / chart helpers for Task prebuilt reports (task_statuses based). */

export function isCancelledLikeStatusName(name) {
  return /\b(cancel|cancelled|canceled|archiv|archived|void|abandon)/i.test(String(name || ''))
}

export function isOpenLikeStatusName(name) {
  const text = String(name || '').trim()
  if (!text) return false
  return /^(open|to[\s-]?do|todo|not[\s-]?started|new|backlog)$/i.test(text)
    || /\b(not[\s-]?started|to[\s-]?do)\b/i.test(text)
}

/**
 * Bucket using task_statuses.is_terminal (not org WO phase maps).
 * Completed = terminal and not cancelled/archived-like.
 * Open = non-terminal open/not-started-like.
 * In Progress = all other non-terminal statuses (In Progress, Waiting, Review, custom).
 */
export function classifyTaskBucket(status) {
  if (!status) return 'open'
  if (status.is_terminal) {
    return isCancelledLikeStatusName(status.name) ? 'cancelled' : 'completed'
  }
  if (isOpenLikeStatusName(status.name)) return 'open'
  return 'in_progress'
}

export function isTaskOverdue(row, status, now = new Date()) {
  if (!row?.due_date) return false
  if (status?.is_terminal) return false
  const dueDay = String(row.due_date).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDay)) return false
  const today = now.toISOString().slice(0, 10)
  return dueDay < today
}

export function taskTypeLabel(taskType) {
  if (taskType === 'recurring') return 'Recurring'
  if (taskType === 'one_time') return 'One-time'
  return taskType || '—'
}

export function buildTaskSummaryKpis(rows = [], now = new Date()) {
  let open = 0
  let inProgress = 0
  let completed = 0
  let overdue = 0

  for (const row of rows) {
    const bucket = row.bucket || classifyTaskBucket({
      name: row.status_name || row.status,
      is_terminal: row.is_terminal,
    })
    if (bucket === 'open') open += 1
    else if (bucket === 'in_progress') inProgress += 1
    else if (bucket === 'completed') completed += 1

    const overdueFlag = row.is_overdue != null
      ? Boolean(row.is_overdue)
      : isTaskOverdue(row, {
        name: row.status_name || row.status,
        is_terminal: row.is_terminal,
      }, now)
    if (overdueFlag) overdue += 1
  }

  return [
    { key: 'total', label: 'Total Tasks', value: rows.length },
    { key: 'open', label: 'Open Tasks', value: open },
    { key: 'in_progress', label: 'In Progress', value: inProgress },
    { key: 'completed', label: 'Completed Tasks', value: completed },
    { key: 'overdue', label: 'Overdue Tasks', value: overdue },
  ]
}

export function chartCountsByKey(rows = [], keyFn, { limit = 12 } = {}) {
  const counts = new Map()
  for (const row of rows) {
    const key = String(keyFn(row) || '—').trim() || '—'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}
