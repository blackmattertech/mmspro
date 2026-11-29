import assert from 'node:assert/strict'
import test from 'node:test'
import { ACCESS_MODULE_GROUPS as clientAccessGroups } from '../lib/accessModules.js'
import { PRODUCT_MODULE_GROUPS as clientProductGroups } from '../lib/orgModules.js'
import { ACCESS_MODULE_GROUPS as serverAccessGroups } from '../../../server/lib/accessModules.js'
import { PRODUCT_MODULE_GROUPS as serverProductGroups } from '../../../server/lib/orgModules.js'
import {
  MASTERS_HUB_ITEMS,
  MASTER_HUB_MODULE_KEYS,
  getBreadcrumbsForPath,
  getNavItems,
  getShortcutOptions,
  isMastersNavPath,
} from './navigation.js'

function indexOfId(items, id) {
  return items.findIndex((item) => item.id === id)
}

test('assets hub card sits between company and vendors', () => {
  const company = indexOfId(MASTERS_HUB_ITEMS, 'company')
  const assets = indexOfId(MASTERS_HUB_ITEMS, 'equipment')
  const vendors = indexOfId(MASTERS_HUB_ITEMS, 'vendors')
  assert.equal(assets, company + 1)
  assert.ok(assets < vendors)
  assert.equal(MASTERS_HUB_ITEMS[assets].label, 'Assets')
  assert.equal(MASTERS_HUB_ITEMS[assets].segment, 'masters/equipment')
})

test('assets is no longer a top-level nav item and masters owns its routes', () => {
  const nav = getNavItems('acme')
  assert.equal(nav.some((item) => item.id === 'equipment'), false)
  assert.equal(nav.some((item) => item.label === 'Assets'), false)
  assert.equal(isMastersNavPath('/acme/masters/equipment'), true)
  assert.equal(isMastersNavPath('/acme/scan/equipment/asset-1'), true)
  assert.equal(isMastersNavPath('/acme/calendar'), false)
  assert.ok(MASTER_HUB_MODULE_KEYS.includes('equipment'))
  assert.ok(MASTER_HUB_MODULE_KEYS.includes('areas'))

  const crumbs = getBreadcrumbsForPath('/acme/masters/equipment', 'acme')
  assert.deepEqual(crumbs.map((crumb) => crumb.label), ['Masters', 'Assets'])

  const shortcuts = getShortcutOptions('acme')
  const masters = shortcuts.find((item) => item.id === 'masters')
  assert.ok(masters?.children?.some((child) => child.id === 'masters/equipment'))
  assert.equal(shortcuts.some((item) => item.id === 'masters/equipment'), false)
})

function assertAssetsEntitlementBetweenCompanyAndVendors(groups) {
  const main = groups.find((group) => group.id === 'main')
  const masters = groups.find((group) => group.id === 'masters')
  assert.equal(main.modules.some((mod) => mod.id === 'equipment'), false)
  const ids = masters.modules.map((mod) => mod.id)
  const assets = ids.indexOf('equipment')
  assert.equal(assets, ids.indexOf('company') + 1)
  assert.ok(assets < ids.indexOf('vendors'))
}

function assertAssetPermissionsBeforeVendors(groups) {
  assert.equal(groups.some((group) => group.id === 'equipment'), false)
  const keys = groups.find((group) => group.id === 'masters').modules.map((mod) => mod.key)
  const vendors = keys.indexOf('vendors')
  assert.ok(keys.indexOf('equipment') >= 0)
  assert.ok(keys.indexOf('equipment') < vendors)
  assert.ok(keys.indexOf('areas') < vendors)
}

test('client and server module catalogs keep assets inside masters', () => {
  assertAssetsEntitlementBetweenCompanyAndVendors(clientProductGroups)
  assertAssetsEntitlementBetweenCompanyAndVendors(serverProductGroups)
  assertAssetPermissionsBeforeVendors(clientAccessGroups)
  assertAssetPermissionsBeforeVendors(serverAccessGroups)
})
