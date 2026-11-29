/**
 * Job nature choices for the assignment dropdown. The work-request form layout
 * carries the full list; the work-order detail may only know the current value.
 */
export function jobNatureSelectOptions({
  detailOptions = [],
  layoutOptions = [],
  catalogOptions = [],
  current = '',
} = {}) {
  const merged = []
  const seen = new Set()
  const add = (value, label) => {
    const next = String(value ?? '').trim()
    if (!next || seen.has(next)) return
    seen.add(next)
    merged.push({ value: next, label: String(label ?? next).trim() || next })
  }
  for (const row of [...layoutOptions, ...catalogOptions, ...detailOptions]) {
    if (row == null || row === '') continue
    if (typeof row === 'string' || typeof row === 'number') add(row, row)
    else add(row.value ?? row.label ?? row.name, row.label ?? row.value ?? row.name)
  }
  const currentValue = String(current ?? '').trim()
  if (currentValue && !seen.has(currentValue)) {
    merged.unshift({ value: currentValue, label: currentValue })
  }
  return merged
}

export function jobNatureCatalogOptions(catalogFields = []) {
  return (catalogFields || [])
    .filter((row) => /^job natures?$/.test(String(row?.name || '').trim().toLowerCase()))
    .flatMap((row) => (Array.isArray(row.dropdown_options) ? row.dropdown_options : []))
}

function isJobNatureLayoutField(field) {
  const id = String(field?.id || '')
  const label = String(field?.label || '').trim().toLowerCase()
  return field?.bindKey === 'job_nature'
    || id === 'system:job_nature'
    || label === 'job nature'
    || label === 'job natures'
}

export function jobNatureFieldOptions(layout) {
  const options = []
  for (const field of layout?.fields || []) {
    if (!isJobNatureLayoutField(field) || !Array.isArray(field.options)) continue
    options.push(...field.options)
  }
  return options
}
