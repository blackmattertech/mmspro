import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canChangeWorkOrderStatus,
  canEditFilledBy,
  canEditWorkOrderStatusProgressRemarks,
  canEditWorkOrderSupervisorStatus,
  isOrderFromOnlyViewer,
  resolveFormActors,
  resolveWorkOrderSupervisor,
} from './formFillership.js'

const orderToDept = 'dept-order-to'
const orderFromDept = 'dept-order-from'
const assigneeId = 'emp-tech-1'

function actorsFor({
  profileId = 'profile-1',
  employeeId = 'emp-other',
  isDepartmentHead = false,
  canApproveIncoming = false,
  isOrgAdmin = false,
  isSupervisor = false,
  requesterId = 'profile-requester',
  assigneeIds = [assigneeId],
} = {}) {
  return resolveFormActors({
    formId: 'work_orders.manual',
    isOrgAdmin,
    profileId,
    employeeId,
    isDepartmentHead,
    employeeDepartmentId: orderToDept,
    canApproveIncoming,
    isSupervisor,
    record: {
      requested_by: requesterId,
      created_by: 'profile-approver',
      assigned_department_id: orderToDept,
      order_to_department_id: orderToDept,
      assignees: assigneeIds.map((id) => ({ id })),
    },
  })
}

test('work-request creator cannot edit WO status, progress, or remarks', () => {
  const actors = actorsFor({
    profileId: 'profile-requester',
    employeeId: 'emp-requester',
    isDepartmentHead: false,
  })
  assert.equal(actors.isCreator, true)
  assert.equal(actors.isTechnician, false)
  assert.equal(actors.isOrderToDeptHead, false)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), false)
  assert.equal(canChangeWorkOrderStatus(actors, 'in_progress'), false)
})

test('assigned technician can edit WO status, progress, and remarks', () => {
  const actors = actorsFor({ employeeId: assigneeId })
  assert.equal(actors.isTechnician, true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'in_progress'), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'verified'), false)
})

test('order-to department head can edit WO status, progress, and remarks', () => {
  const actors = actorsFor({
    employeeId: 'emp-head',
    isDepartmentHead: true,
  })
  assert.equal(actors.isOrderToDeptHead, true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'completed'), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'closed'), true)
})

test('order-to approver without head flag can still drive lifecycle when canApproveIncoming', () => {
  const actors = actorsFor({
    employeeId: 'emp-approver',
    canApproveIncoming: true,
  })
  assert.equal(actors.isOrderToDeptHead, true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
})

test('supervisor can verify or close but not set progress without assignee/order-to role', () => {
  const actors = actorsFor({
    employeeId: 'emp-supervisor',
    isSupervisor: true,
  })
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), false)
  assert.equal(canEditWorkOrderSupervisorStatus(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'verified'), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'in_progress'), false)
})

test('org admin can edit status, progress, remarks, and closeout', () => {
  const actors = actorsFor({ isOrgAdmin: true, employeeId: 'emp-admin' })
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canEditWorkOrderSupervisorStatus(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'closed'), true)
})

test('order-from department cannot change work order status or fill fields', () => {
  const actors = resolveFormActors({
    formId: 'work_orders.manual',
    profileId: 'profile-from',
    employeeId: 'emp-from',
    isDepartmentHead: true,
    employeeDepartmentId: orderFromDept,
    isSupervisor: true,
    record: {
      requested_by: 'profile-requester',
      assigned_department_id: orderToDept,
      order_to_department_id: orderToDept,
      order_from_department_id: orderFromDept,
      assignees: [{ id: assigneeId }],
    },
  })
  assert.equal(actors.isOrderFromDepartment, true)
  assert.equal(actors.isOrderToDeptHead, false)
  assert.equal(isOrderFromOnlyViewer(actors), true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), false)
  assert.equal(canEditWorkOrderSupervisorStatus(actors), false)
  assert.equal(canChangeWorkOrderStatus(actors, 'verified'), false)
  assert.equal(canChangeWorkOrderStatus(actors, 'in_progress'), false)
  assert.equal(canEditFilledBy('any', actors), false)
  assert.equal(canEditFilledBy('technician', actors), false)
})

test('order-from assignee can still edit the work order', () => {
  const actors = resolveFormActors({
    formId: 'work_orders.manual',
    employeeId: assigneeId,
    employeeDepartmentId: orderFromDept,
    isSupervisor: true,
    record: {
      order_from_department_id: orderFromDept,
      order_to_department_id: orderToDept,
      assigned_department_id: orderToDept,
      assignees: [{ id: assigneeId }],
    },
  })
  assert.equal(actors.isTechnician, true)
  assert.equal(isOrderFromOnlyViewer(actors), false)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canEditFilledBy('any', actors), true)
})

test('order-to department head can still edit when order from is a different department', () => {
  const actors = resolveFormActors({
    formId: 'work_orders.manual',
    employeeId: 'emp-head',
    isDepartmentHead: true,
    employeeDepartmentId: orderToDept,
    record: {
      order_from_department_id: orderFromDept,
      order_to_department_id: orderToDept,
      assigned_department_id: orderToDept,
      assignees: [{ id: assigneeId }],
    },
  })
  assert.equal(actors.isOrderFromDepartment, false)
  assert.equal(actors.isOrderToDeptHead, true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'closed'), true)
  assert.equal(canEditFilledBy('any', actors), true)
})

test('same-department order from is not locked out of the work order', () => {
  const actors = resolveFormActors({
    formId: 'work_orders.manual',
    employeeId: 'emp-head',
    isDepartmentHead: true,
    employeeDepartmentId: orderToDept,
    record: {
      order_from_department_id: orderToDept,
      order_to_department_id: orderToDept,
      assigned_department_id: orderToDept,
      assignees: [],
    },
  })
  assert.equal(actors.isOrderFromDepartment, false)
  assert.equal(actors.isOrderToDeptHead, true)
  assert.equal(canEditWorkOrderStatusProgressRemarks(actors), true)
  assert.equal(canChangeWorkOrderStatus(actors, 'closed'), true)
})

test('org admin in the order-from department can still edit the work order', () => {
  const actors = resolveFormActors({
    formId: 'work_orders.manual',
    isOrgAdmin: true,
    employeeId: 'emp-admin',
    employeeDepartmentId: orderFromDept,
    record: {
      order_from_department_id: orderFromDept,
      order_to_department_id: orderToDept,
      assigned_department_id: orderToDept,
      assignees: [],
    },
  })
  assert.equal(isOrderFromOnlyViewer(actors), false)
  assert.equal(canEditWorkOrderSupervisorStatus(actors), true)
  assert.equal(canEditFilledBy('any', actors), true)
})

test('order-from lock does not apply to the work request form', () => {
  const actors = resolveFormActors({
    formId: 'work_request.create',
    employeeId: 'emp-from',
    isDepartmentHead: true,
    employeeDepartmentId: orderFromDept,
    record: {
      order_from_department_id: orderFromDept,
      order_to_department_id: orderToDept,
    },
  })
  assert.equal(actors.isOrderFromDepartment, false)
  assert.equal(canEditFilledBy('any', actors), true)
})

test('approving work order permission is supervisor only inside order to', () => {
  const record = {
    order_to_department_id: orderToDept,
    assigned_department_id: orderToDept,
    order_from_department_id: orderFromDept,
    supervisor_id: 'profile-named',
  }
  assert.equal(resolveWorkOrderSupervisor({
    canApproveWorkOrders: true,
    employeeDepartmentId: orderFromDept,
    record,
  }), false)
  assert.equal(resolveWorkOrderSupervisor({
    canApproveWorkOrders: true,
    employeeDepartmentId: orderToDept,
    record,
  }), true)
  assert.equal(resolveWorkOrderSupervisor({
    profileId: 'profile-named',
    employeeDepartmentId: 'dept-other',
    record,
  }), true)
  assert.equal(resolveWorkOrderSupervisor({
    canApproveWorkOrders: true,
    employeeDepartmentId: 'dept-other',
    record,
  }), false)
})
