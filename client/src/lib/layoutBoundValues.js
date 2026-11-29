import { parseLayoutId } from './formLayoutIds.js'

export function normalizeLayoutHint(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/**
 * True when the layout still renders `key` through the form's own state:
 * a `system:<key>` field, or any field whose bindKey is that key.
 * Custom and catalog fields with only a matching label are not native.
 */
export function layoutUsesNativeField(layout, key) {
  const wanted = String(key || '')
  if (!wanted) return false
  for (const field of layout?.fields || []) {
    if (!field || field.skipped) continue
    const parsed = parseLayoutId(field.id)
    if (parsed.kind === 'system' && parsed.value === wanted) return true
    if (String(field.bindKey || '').trim() === wanted) return true
  }
  return false
}

export function findLayoutFieldByKey(layout, key, hints = []) {
  const wanted = [key, ...hints].map(normalizeLayoutHint).filter(Boolean)
  if (!wanted.length) return null
  for (const field of layout?.fields || []) {
    if (!field || field.skipped) continue
    const parsed = parseLayoutId(field.id)
    const bind = field.bindKey || (parsed.kind === 'system' ? parsed.value : '')
    const label = normalizeLayoutHint(field.label)
    if (wanted.includes(normalizeLayoutHint(bind)) || wanted.includes(label)) return field
  }
  return null
}

/** Catalog inputs are stored under the bare catalog id. Everything else uses the layout field id. */
export function layoutFieldStorageKey(field) {
  const parsed = parseLayoutId(field?.id)
  if (parsed.kind === 'catalog' && parsed.value) return parsed.value
  return String(field?.id || '')
}

export function readStoredLayoutValue(field, layoutValues) {
  if (!field || !layoutValues || typeof layoutValues !== 'object') return undefined
  const parsed = parseLayoutId(field.id)
  if (parsed.kind === 'catalog' && parsed.value) {
    if (Object.prototype.hasOwnProperty.call(layoutValues, parsed.value)) {
      return layoutValues[parsed.value]
    }
  }
  if (Object.prototype.hasOwnProperty.call(layoutValues, field.id)) {
    return layoutValues[field.id]
  }
  return undefined
}

function unwrapStoredValue(raw) {
  if (raw == null) return ''
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'object') {
    if (raw.value != null && typeof raw.value !== 'object') return raw.value
    if (raw.value_text != null) return raw.value_text
    if (raw.label != null && typeof raw.label !== 'object') return raw.label
    if (raw.name != null && typeof raw.name !== 'object') return raw.name
    return ''
  }
  return raw
}

/**
 * Value the user can edit.
 * Native fields keep React state. Custom and catalog fields use the layout value,
 * including an explicit empty string, and fall back to state only when that
 * layout key has not been stored yet.
 */
export function readLayoutBoundValue({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  key,
  hints = [],
  stateValue = '',
  native,
} = {}) {
  const isNative = native !== undefined ? Boolean(native) : layoutUsesNativeField(layout, key)
  if (!hasLayout || !layout || isNative) return stateValue
  const field = findLayoutFieldByKey(layout, key, hints)
  if (!field) return stateValue
  const stored = readStoredLayoutValue(field, layoutValues)
  if (stored === undefined) return stateValue
  return unwrapStoredValue(stored)
}

/**
 * Fill layout keys that are not on screen as native fields and have no stored
 * value yet. Existing `org_form_field_values` entries are left alone.
 *
 * `entries`: [{ key, hints, recordValue, native, mapValue }]
 */
export function seedLayoutBoundValues({
  hasLayout = false,
  layout = null,
  layoutValues = {},
  entries = [],
} = {}) {
  if (!hasLayout || !layout) return {}
  const patch = {}
  for (const entry of entries) {
    const key = entry?.key
    if (!key) continue
    const isNative = entry.native !== undefined
      ? Boolean(entry.native)
      : layoutUsesNativeField(layout, key)
    if (isNative) continue
    const field = findLayoutFieldByKey(layout, key, entry.hints || [])
    if (!field) continue
    if (readStoredLayoutValue(field, layoutValues) !== undefined) continue
    const raw = entry.recordValue
    const text = Array.isArray(raw) ? raw : String(raw ?? '').trim()
    if (Array.isArray(text) ? !text.length : !text) continue
    const storageKey = layoutFieldStorageKey(field)
    if (!storageKey) continue
    patch[storageKey] = typeof entry.mapValue === 'function'
      ? entry.mapValue(raw, field)
      : raw
  }
  return patch
}
