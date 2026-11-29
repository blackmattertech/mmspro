function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 })
}

function itemLabel(items, item) {
  return items.length > 1 ? `Item ${item.line_number}: ` : ''
}

/**
 * Rules every saved warranty line must satisfy. Takes normalized items
 * (see normalizeWarrantyItems) and throws a 400 describing the first problem.
 */
export function assertWarrantyItemRules(items) {
  for (const item of items) {
    const prefix = itemLabel(items, item)
    if (!item.serial_number) {
      throw badRequest(`${prefix}Serial number is required.`)
    }
    if (!item.responsible_employee_id) {
      throw badRequest(`${prefix}Responsible person is required.`)
    }
    if (item.invoice_date && item.warranty_start && item.warranty_start < item.invoice_date) {
      throw badRequest(`${prefix}Warranty start date cannot be before the invoice date.`)
    }
  }
}

/**
 * Reference rules for saved lines: the responsible person must exist, and non-admins
 * can only use people and assets from their own department. References already stored
 * on the record are kept as they are, so editing never fails on older data.
 * @param {Array} items normalized warranty items
 * @param {{
 *   scopedDepartmentId: string|null,
 *   equipmentDepartments: Map<string, string|null>,
 *   employeeDepartments: Map<string, string|null>,
 *   keepEquipmentIds?: Set<string>,
 *   keepEmployeeIds?: Set<string>,
 * }} context scopedDepartmentId is null for admins (no department limit)
 * @returns {string|null} first problem, or null
 */
export function findReferenceViolation(items, {
  scopedDepartmentId,
  equipmentDepartments,
  employeeDepartments,
  keepEquipmentIds = new Set(),
  keepEmployeeIds = new Set(),
}) {
  for (const item of items) {
    const prefix = itemLabel(items, item)
    const employeeId = item.responsible_employee_id
    if (employeeId && !keepEmployeeIds.has(employeeId)) {
      if (!employeeDepartments.has(employeeId)) {
        return `${prefix}Responsible person was not found.`
      }
      if (scopedDepartmentId && employeeDepartments.get(employeeId) !== scopedDepartmentId) {
        return `${prefix}The responsible person must be from your department.`
      }
    }
    if (scopedDepartmentId && item.equipment_id && !keepEquipmentIds.has(item.equipment_id)) {
      if (equipmentDepartments.get(item.equipment_id) !== scopedDepartmentId) {
        return `${prefix}You can only link assets from your own department.`
      }
    }
  }
  return null
}
