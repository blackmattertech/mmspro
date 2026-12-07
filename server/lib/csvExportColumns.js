import { loadOrgCatalogFields } from './orgFormLayouts.js'
import { plainTextFromRich } from './richText.js'

const LABEL_ALIASES = {
  workcenters: 'workcenter',
  jobpriority: 'priority',
  jobstatus: 'status',
  plantfacility: 'location',
  // Equipment name / Equipment Location stay as distinct catalog columns (field:*).
}

/** Catalog field types that hold free-form long text (wrapped in Excel exports). */
const LONG_FIELD_TYPES = new Set(['textarea', 'multiline', 'long_text', 'rich_text'])

function canonicalLabel(label) {
  const key = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  return LABEL_ALIASES[key] || key
}

function storedText(value) {
  if (value == null || value === '') return ''
  if (Array.isArray(value)) return value.map((item) => storedText(item)).filter(Boolean).join(', ')
  if (typeof value === 'object') {
    if (value.value_text) return plainTextFromRich(value.value_text)
    if (value.label) return plainTextFromRich(value.label)
    if (value.name) return plainTextFromRich(value.name)
    if (value.value != null) return storedText(value.value)
    return ''
  }
  return plainTextFromRich(value)
}

function hierarchyValue(row, name, fieldId) {
  const items = Array.isArray(row?.asset_hierarchy) ? row.asset_hierarchy : []
  if (fieldId) {
    const byId = items.find((item) => item.field_id === fieldId && plainTextFromRich(item.value))
    if (byId) return plainTextFromRich(byId.value)
  }
  const key = canonicalLabel(name)
  if (!key) return ''
  const byName = items.find((item) => canonicalLabel(item.field_name) === key && plainTextFromRich(item.value))
  return byName ? plainTextFromRich(byName.value) : ''
}

export function catalogCellValue(row, field) {
  const fieldId = field.id
  const saved = row?.field_values && !Array.isArray(row.field_values)
    ? storedText(row.field_values[fieldId])
    : ''
  if (saved) return saved
  const formValue = storedText(row?.form_field_values?.[fieldId])
  if (formValue) return formValue
  const list = Array.isArray(row?.field_values) ? row.field_values : []
  const match = list.find((item) => item.field_id === fieldId)
  if (match) {
    const text = storedText(match.value_text || match.value_json || match.value)
    if (text) return text
  }
  return hierarchyValue(row, field.name, fieldId)
}

export async function withCatalogColumns(orgId, columns, { source = '' } = {}) {
  let fields = []
  try {
    fields = await loadOrgCatalogFields(orgId)
  } catch {
    fields = []
  }
  const used = new Set((columns || []).map((col) => canonicalLabel(col.label)))
  const extra = []
  for (const field of fields) {
    if (!field?.id || !field?.name) continue
    if (field.is_active === false) continue
    if (field.field_type === 'file' || field.field_type === 'image') continue
    if (field.kind && field.kind !== 'parent') continue
    if (source && field.field_source && field.field_source !== source) continue
    if (used.has(canonicalLabel(field.name))) continue
    used.add(canonicalLabel(field.name))
    extra.push({
      label: field.name,
      kind: LONG_FIELD_TYPES.has(String(field.field_type || '').toLowerCase()) ? 'long' : undefined,
      value: (row) => catalogCellValue(row, field),
    })
  }
  return [...columns, ...extra]
}
