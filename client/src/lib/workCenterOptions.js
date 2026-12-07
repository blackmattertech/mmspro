/**
 * Build FilterableSelect options for work centers.
 * Value is the work-center name string (native `work_center` column), not UUID.
 * Keeps the current value even if that master row is inactive/deleted.
 */
export function workCenterSelectOptions(rows, currentValue) {
  const seen = new Set()
  const options = []
  for (const row of rows || []) {
    const name = String(row?.name || '').trim()
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    options.push({
      value: name,
      label: row.code ? `${name} (${row.code})` : name,
    })
  }
  const current = String(currentValue || '').trim()
  if (current && !seen.has(current.toLowerCase())) {
    options.unshift({ value: current, label: current })
  }
  return options
}
