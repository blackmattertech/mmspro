export const TEXT_FILTER_OPS = [
  { value: 'contains', label: 'Contains' },
  { value: 'not_contains', label: 'Does not contain' },
  { value: 'eq', label: 'Equals' },
  { value: 'neq', label: 'Does not equal' },
  { value: 'starts', label: 'Starts with' },
  { value: 'ends', label: 'Ends with' },
  { value: 'empty', label: 'Is empty' },
  { value: 'not_empty', label: 'Is not empty' },
]

export const NUMBER_FILTER_OPS = [
  { value: 'eq', label: 'Equals' },
  { value: 'neq', label: 'Does not equal' },
  { value: 'gt', label: 'Greater than' },
  { value: 'gte', label: 'Greater than or equal' },
  { value: 'lt', label: 'Less than' },
  { value: 'lte', label: 'Less than or equal' },
  { value: 'between', label: 'Between' },
  { value: 'empty', label: 'Is empty' },
  { value: 'not_empty', label: 'Is not empty' },
]

const VALUELESS = new Set(['empty', 'not_empty'])

export function columnFilterOps(kind) {
  return kind === 'number' ? NUMBER_FILTER_OPS : TEXT_FILTER_OPS
}

export function defaultColumnFilterOp(kind) {
  return kind === 'number' ? 'eq' : 'contains'
}

export function isColumnFilterActive(filter) {
  if (filter == null || filter === '') return false
  if (typeof filter !== 'object') return String(filter).trim().length > 0
  if (VALUELESS.has(filter.op)) return true
  if (filter.op === 'between') {
    return String(filter.value ?? '').trim() !== '' && String(filter.valueTo ?? '').trim() !== ''
  }
  return String(filter.value ?? '').trim() !== ''
}

function textOf(value) {
  return String(value ?? '').trim().toLowerCase()
}

function isBlankText(value) {
  const text = textOf(value)
  return text === '' || text === '—' || text === '-' || text === 'n/a' || text === 'na'
}

function numberOf(raw) {
  if (raw == null || raw === '') return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const cleaned = String(raw).replace(/,/g, '').trim()
  if (!cleaned || /^n\/?a$/i.test(cleaned) || cleaned === '—' || cleaned === '-') return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

function compareNumber(left, op, right, rightTo) {
  if (op === 'empty') return left == null
  if (op === 'not_empty') return left != null
  if (left == null || right == null) return false
  if (op === 'eq') return left === right
  if (op === 'neq') return left !== right
  if (op === 'gt') return left > right
  if (op === 'gte') return left >= right
  if (op === 'lt') return left < right
  if (op === 'lte') return left <= right
  if (op === 'between') {
    if (rightTo == null) return false
    const low = Math.min(right, rightTo)
    const high = Math.max(right, rightTo)
    return left >= low && left <= high
  }
  return false
}

/**
 * filter is either a plain "contains" string (older tables) or { op, value, valueTo }.
 * kind "number" compares the raw number; anything else compares text.
 */
export function matchesColumnFilter(cell, filter, kind = 'text') {
  if (!isColumnFilterActive(filter)) return true
  if (typeof filter !== 'object') {
    return textOf(cell).includes(textOf(filter))
  }

  const op = filter.op || defaultColumnFilterOp(kind)
  if (kind === 'number') {
    return compareNumber(numberOf(cell), op, numberOf(filter.value), numberOf(filter.valueTo))
  }

  const hay = textOf(cell)
  const needle = textOf(filter.value)
  if (op === 'empty') return isBlankText(cell)
  if (op === 'not_empty') return !isBlankText(cell)
  if (op === 'eq') return hay === needle
  if (op === 'neq') return hay !== needle
  if (op === 'starts') return hay.startsWith(needle)
  if (op === 'ends') return hay.endsWith(needle)
  if (op === 'not_contains') return !hay.includes(needle)
  return hay.includes(needle)
}
