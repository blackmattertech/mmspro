/** Add or remove one value. Empty values are ignored. Existing order is kept. */
export function toggleMultiValue(values, next) {
  const list = (Array.isArray(values) ? values : [])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
  const value = String(next ?? '').trim()
  if (!value) return list
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}
