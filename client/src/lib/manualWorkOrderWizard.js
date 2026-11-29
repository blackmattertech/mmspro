import {
  sortLayoutItems,
  parseLayoutId,
  isPrimaryAssetPickerField,
  isAssetPickerControlField,
} from './formLayoutIds.js'

export {
  isPrimaryAssetPickerField as isAssetPickerLayoutField,
} from './formLayoutIds.js'

export function isAssetLayoutSection(sectionId, section, layout) {
  return (layout?.fields || []).some((field) => (
    field.sectionId === sectionId && isPrimaryAssetPickerField(field)
  ))
}

function normalizeOrderFieldBindKey(field) {
  if (!field || field.bindKey) return field
  const parsed = parseLayoutId(field.id)
  if (parsed.kind === 'system') return field
  const label = normalizeLabel(field.label)
  if (label === 'orderto' || label === 'ordertodepartment') {
    return { ...field, bindKey: 'order_to_department_id' }
  }
  if (label === 'orderfrom' || label === 'orderfromdepartment') {
    return { ...field, bindKey: 'order_from_department_id' }
  }
  return field
}

/**
 * Manual WO layout — Asset picker already normalized via useFormLayout.
 * Also ensures Order From / Order To fields get system bindKeys so the wizard
 * can lock Order To to the creator's department for non-admins.
 */
export function prepareManualLayout(layout) {
  if (!layout) return layout
  const fields = Array.isArray(layout.fields)
    ? layout.fields.map(normalizeOrderFieldBindKey)
    : layout.fields
  if (fields === layout.fields) return layout
  return { ...layout, fields }
}

function sectionHasContent(layout, section) {
  const fields = (layout?.fields || []).filter((field) => field.sectionId === section.id && !field.skipped)
  const groups = (layout?.groups || []).filter((group) => group.sectionId === section.id && !group.skipped)
  if (fields.length || groups.length) return true
  return isAssetLayoutSection(section.id, section, layout)
}

export function manualWorkOrderSections(layout) {
  return sortLayoutItems(layout?.sections || [])
    .filter((section) => sectionHasContent(layout, section))
}

/** Sections per wizard page: 1–3, then 4–5, then 6–7, then the same sizes again. */
export const SECTION_PAGE_SIZES = [3, 2, 2]

/**
 * Club ordered steps into pages. Each page keeps every section in that club.
 * Sizes repeat after the last group, so an 8th section starts the next page of 3.
 */
export function clubSectionPages(steps, groupSizes = SECTION_PAGE_SIZES) {
  const source = steps || []
  const sizes = (groupSizes || []).map((size) => Number(size)).filter((size) => size > 0)
  if (!source.length) return []
  if (!sizes.length) {
    return source.map((step, index) => ({
      id: index + 1,
      key: step.key || step.sectionId || String(index + 1),
      sectionId: step.sectionId || null,
      sectionIds: step.sectionIds?.length
        ? step.sectionIds
        : (step.sectionId ? [step.sectionId] : []),
      label: step.label || `Step ${index + 1}`,
      items: [step],
    }))
  }

  const pages = []
  let cursor = 0
  let sizeIndex = 0
  while (cursor < source.length) {
    const chunk = source.slice(cursor, cursor + sizes[sizeIndex % sizes.length])
    cursor += chunk.length
    sizeIndex += 1
    const sectionIds = chunk.flatMap((step) => (
      step.sectionIds?.length ? step.sectionIds : (step.sectionId ? [step.sectionId] : [])
    ))
    pages.push({
      id: pages.length + 1,
      key: chunk.map((step) => step.key || step.sectionId || step.label).join('+'),
      sectionId: sectionIds[0] || null,
      sectionIds,
      label: chunk.map((step) => step.label).filter(Boolean).join(' · ') || `Step ${pages.length + 1}`,
      items: chunk,
    })
  }
  return pages
}

/** One wizard step per section that still has fields. */
export function manualWorkOrderSteps(layout) {
  return manualWorkOrderSections(layout).map((section, index) => ({
    id: index + 1,
    key: section.id,
    sectionId: section.id,
    sectionIds: [section.id],
    label: section.label || `Section ${index + 1}`,
  }))
}

/**
 * Group layout sections into wizard pages (default: 2 sections per page).
 * Labels join section titles with " · " so the stepper stays readable.
 */
export function manualWorkOrderPages(layout, { sectionsPerPage = 2 } = {}) {
  const sections = manualWorkOrderSections(layout)
  const size = Math.max(1, Number(sectionsPerPage) || 2)
  const pages = []
  for (let i = 0; i < sections.length; i += size) {
    const chunk = sections.slice(i, i + size)
    const sectionIds = chunk.map((section) => section.id)
    pages.push({
      id: pages.length + 1,
      key: sectionIds.join('+'),
      sectionIds,
      sectionId: sectionIds[0],
      label: chunk
        .map((section) => section.label || section.id)
        .filter(Boolean)
        .join(' · ') || `Step ${pages.length + 1}`,
    })
  }
  return pages
}

export function layoutForSections(layout, sectionIds = []) {
  if (!layout) return layout
  const ids = new Set((sectionIds || []).filter(Boolean))
  if (!ids.size) return layout
  return {
    ...layout,
    sections: (layout.sections || []).filter((section) => ids.has(section.id)),
    fields: (layout.fields || []).filter((field) => ids.has(field.sectionId)),
    groups: (layout.groups || []).filter((group) => ids.has(group.sectionId)),
  }
}

export function layoutForSection(layout, sectionId) {
  if (!layout || !sectionId) return layout
  return layoutForSections(layout, [sectionId])
}

function normalizeLabel(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/** Find a layout field by bindKey, system key, or loose label. */
export function findLayoutFieldByHint(layout, hints = []) {
  const wanted = hints.map(normalizeLabel).filter(Boolean)
  for (const field of layout?.fields || []) {
    const parsed = parseLayoutId(field?.id)
    const bind = field?.bindKey || (parsed.kind === 'system' ? parsed.value : '')
    const label = normalizeLabel(field?.label)
    if (wanted.includes(normalizeLabel(bind)) || wanted.includes(label)) return field
  }
  return null
}

export function readFieldValue(layout, values, hints = []) {
  const field = findLayoutFieldByHint(layout, hints)
  if (!field) return ''
  const value = values?.[field.id]
  return value == null ? '' : value
}

export function canonicalPriority(value) {
  const text = String(value || '').trim().toLowerCase()
  return text === 'high' || text === 'medium' || text === 'low' ? text : ''
}

export { isAssetPickerControlField }
