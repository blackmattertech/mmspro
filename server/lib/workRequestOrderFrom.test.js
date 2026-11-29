import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isOrderFromSelectable,
  resolveLinkedWorkOrderAssignment,
  resolveOrderFromDepartmentId,
} from './workRequestService.js'

test('only org admins may select Order From', () => {
  assert.equal(isOrderFromSelectable(true), true)
  assert.equal(isOrderFromSelectable(false), false)
  assert.equal(isOrderFromSelectable(undefined), false)
})

test('non-admins are locked to their employee department', () => {
  assert.equal(
    resolveOrderFromDepartmentId({
      isOrgAdmin: false,
      employeeDepartmentId: 'dept-mine',
      requestedOrderFromId: 'dept-other',
    }),
    'dept-mine',
  )
  assert.equal(
    resolveOrderFromDepartmentId({
      isOrgAdmin: false,
      employeeDepartmentId: null,
      requestedOrderFromId: 'dept-other',
    }),
    null,
  )
})

test('org admins may choose Order From and still fall back to their department', () => {
  assert.equal(
    resolveOrderFromDepartmentId({
      isOrgAdmin: true,
      employeeDepartmentId: 'dept-mine',
      requestedOrderFromId: 'dept-other',
    }),
    'dept-other',
  )
  assert.equal(
    resolveOrderFromDepartmentId({
      isOrgAdmin: true,
      employeeDepartmentId: 'dept-mine',
      requestedOrderFromId: null,
    }),
    'dept-mine',
  )
  assert.equal(
    resolveOrderFromDepartmentId({
      isOrgAdmin: true,
      employeeDepartmentId: null,
      requestedOrderFromId: 'dept-picked',
    }),
    'dept-picked',
  )
})

test('resolveLinkedWorkOrderAssignment prioritizes wr.order_to_department_id over equipment.department_id', () => {
  const result = resolveLinkedWorkOrderAssignment({
    orderToDepartmentId: 'dept-order-to',
    equipmentDepartmentId: 'dept-asset-owner',
    equipmentLocationId: 'loc-1',
  })
  assert.equal(result.departmentId, 'dept-order-to')
  assert.equal(result.assignedDepartmentId, 'dept-order-to')
  assert.equal(result.assignedLocationId, 'loc-1')
})

test('resolveLinkedWorkOrderAssignment falls back across location sources when asset and Order To dept have null location', () => {
  // Falls back to Order From department location
  assert.deepEqual(
    resolveLinkedWorkOrderAssignment({
      orderToDepartmentId: 'dept-order-to',
      equipmentLocationId: null,
      orderToDepartmentLocationId: null,
      orderFromDepartmentLocationId: 'loc-from',
    }),
    {
      departmentId: 'dept-order-to',
      assignedDepartmentId: 'dept-order-to',
      assignedLocationId: 'loc-from',
    },
  )

  // Falls back to requester / approver / single org location so assignedDepartmentId is preserved
  assert.deepEqual(
    resolveLinkedWorkOrderAssignment({
      orderToDepartmentId: 'dept-order-to',
      requesterLocationId: 'loc-requester',
    }),
    {
      departmentId: 'dept-order-to',
      assignedDepartmentId: 'dept-order-to',
      assignedLocationId: 'loc-requester',
    },
  )

  assert.deepEqual(
    resolveLinkedWorkOrderAssignment({
      orderToDepartmentId: 'dept-order-to',
      approverLocationId: 'loc-approver',
    }),
    {
      departmentId: 'dept-order-to',
      assignedDepartmentId: 'dept-order-to',
      assignedLocationId: 'loc-approver',
    },
  )

  assert.deepEqual(
    resolveLinkedWorkOrderAssignment({
      orderToDepartmentId: 'dept-order-to',
      singleOrgLocationId: 'loc-only',
    }),
    {
      departmentId: 'dept-order-to',
      assignedDepartmentId: 'dept-order-to',
      assignedLocationId: 'loc-only',
    },
  )
})
