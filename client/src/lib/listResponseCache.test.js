import test from 'node:test'
import assert from 'node:assert/strict'
import {
  listResponseCacheKey,
  getCachedListResponse,
  setCachedListResponse,
  isListResponseFresh,
  invalidateListResponseCache,
} from './listResponseCache.js'
import { notifyTabCountsChanged } from './tabCountEvents.js'

test('listResponseCache stores and reads fresh entries', () => {
  invalidateListResponseCache()
  const key = listResponseCacheKey('wo-received', { limit: 10, offset: 0 })
  assert.equal(getCachedListResponse(key), null)

  const payload = [{ id: '1' }]
  payload.total = 1
  setCachedListResponse(key, payload)

  const entry = getCachedListResponse(key)
  assert.ok(entry)
  assert.equal(entry.data, payload)
  assert.equal(isListResponseFresh(entry), true)
})

test('invalidateListResponseCache clears by namespace prefix', () => {
  invalidateListResponseCache()
  setCachedListResponse(listResponseCacheKey('wo-manual', { a: 1 }), [])
  setCachedListResponse(listResponseCacheKey('wr-my', { a: 1 }), [])
  invalidateListResponseCache('wo-manual')
  assert.equal(getCachedListResponse(listResponseCacheKey('wo-manual', { a: 1 })), null)
  assert.ok(getCachedListResponse(listResponseCacheKey('wr-my', { a: 1 })))
  invalidateListResponseCache()
})

test('notifyTabCountsChanged invalidates matching work_orders and work_requests list caches', () => {
  invalidateListResponseCache()
  const woAllKey = listResponseCacheKey('wo-all', { limit: 10 })
  const woUnassignedKey = listResponseCacheKey('wo-unassigned', { limit: 10 })
  const woAssignedKey = listResponseCacheKey('wo-assigned', { limit: 10 })
  const wrIncomingKey = listResponseCacheKey('wr-incoming', { limit: 10 })

  setCachedListResponse(woAllKey, [{ id: 'wo-1' }])
  setCachedListResponse(woUnassignedKey, [{ id: 'wo-1' }])
  setCachedListResponse(woAssignedKey, [{ id: 'wo-2' }])
  setCachedListResponse(wrIncomingKey, [{ id: 'wr-1' }])

  notifyTabCountsChanged('work_orders')
  assert.equal(getCachedListResponse(woAllKey), null)
  assert.equal(getCachedListResponse(woUnassignedKey), null)
  assert.equal(getCachedListResponse(woAssignedKey), null)
  assert.ok(getCachedListResponse(wrIncomingKey))

  notifyTabCountsChanged('work_requests')
  assert.equal(getCachedListResponse(wrIncomingKey), null)
  invalidateListResponseCache()
})
