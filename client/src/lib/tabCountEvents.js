import { invalidateReferenceCache } from './referenceDataCache.js'
import { invalidateListResponseCache } from './listResponseCache.js'

export const TAB_COUNTS_EVENT = 'mmspro:tab-counts'

function invalidateListCachesForModule(module) {
  try {
    if (!module || module === 'work_orders') {
      invalidateListResponseCache('wo-')
    }
    if (!module || module === 'work_requests') {
      invalidateListResponseCache('wr-')
    }
  } catch {
    // list cache helper may be unavailable in isolated test environments
  }
}

export function notifyTabCountsChanged(module) {
  try {
    invalidateReferenceCache('tab-counts')
  } catch {
    // cache helper may be unavailable in tests
  }
  invalidateListCachesForModule(module)
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(TAB_COUNTS_EVENT, { detail: { module } }))
}

/** Same-session activity bus — aliases tab count notify for list refresh listeners. */
export function notifyActivity(module) {
  notifyTabCountsChanged(module)
}
