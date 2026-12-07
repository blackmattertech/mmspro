/**
 * Extra columns shown on every checklist fill-in row (UI + PDF).
 * Stored in checklist_values under "<fieldId>::<key>" so no schema change is needed.
 * Action performance (the field's own answer) stays under the plain field id.
 */

export const CHECKLIST_EXTRA_KEY_SEP = '::'

export const CHECKLIST_EXTRA_COLUMNS = [
  { key: 'current_value', label: 'Current Value', valueType: 'text' },
  { key: 'after_repair', label: 'After Repair', valueType: 'boolean' },
  { key: 'findings', label: 'Findings', valueType: 'text' },
  { key: 'corrective_action', label: 'Corrective action', valueType: 'text' },
]

const EXTRA_KEYS = new Set(CHECKLIST_EXTRA_COLUMNS.map((col) => col.key))

export function checklistExtraKey(fieldId, columnKey) {
  const id = String(fieldId || '').trim()
  const key = String(columnKey || '').trim()
  if (!id || !key || !EXTRA_KEYS.has(key)) return null
  return `${id}${CHECKLIST_EXTRA_KEY_SEP}${key}`
}

export function checklistExtraValue(values, fieldId, columnKey) {
  const mapKey = checklistExtraKey(fieldId, columnKey)
  if (!mapKey || !values || typeof values !== 'object') return undefined
  return values[mapKey]
}

export function isChecklistExtraKey(key) {
  const text = String(key || '')
  const sep = text.lastIndexOf(CHECKLIST_EXTRA_KEY_SEP)
  if (sep <= 0) return false
  return EXTRA_KEYS.has(text.slice(sep + CHECKLIST_EXTRA_KEY_SEP.length))
}

