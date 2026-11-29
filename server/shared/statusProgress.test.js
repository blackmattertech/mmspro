import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isCompletedProgressStatus,
  lifecycleProgressPatchForTransition,
  progressPercentForStatus,
  resolveProgressPercent,
} from './statusProgress.js'

const ORG_STATUSES = [
  { key: 'draft', sort_order: 0, is_terminal: false, is_active: true },
  { key: 'assigned', sort_order: 1, is_terminal: false, is_active: true },
  { key: 'started', sort_order: 3, is_terminal: false, is_active: true },
  { key: 'in_progress', sort_order: 4, is_terminal: false, is_active: true },
  { key: 'completed', sort_order: 8, is_terminal: false, is_active: true },
  { key: 'verified', sort_order: 9, is_terminal: false, is_active: true },
  { key: 'closed', sort_order: 10, is_terminal: true, is_active: true },
  { key: 'archived_done', sort_order: 11, is_terminal: true, is_active: true },
]

test('progressPercentForStatus returns 100 for completed, verified, closed, and terminal org statuses', () => {
  assert.equal(progressPercentForStatus('completed', ORG_STATUSES), 100)
  assert.equal(progressPercentForStatus('verified', ORG_STATUSES), 100)
  assert.equal(progressPercentForStatus('closed', ORG_STATUSES), 100)
  assert.equal(progressPercentForStatus('archived_done', ORG_STATUSES), 100)
})

test('resolveProgressPercent fills to 100% when completed across every work order source', () => {
  const sources = [
    'approved_work_request',
    'preventive_maintenance',
    'manual',
    'user_self_request',
    'breakdown',
    undefined,
  ]
  for (const source_type of sources) {
    assert.equal(
      resolveProgressPercent({ source_type, status: 'completed', progress_percent: null }, ORG_STATUSES),
      100,
      `expected 100% for source_type=${source_type} with null progress_percent`,
    )
    assert.equal(
      resolveProgressPercent({ source_type, status: 'completed', progress_percent: 35 }, ORG_STATUSES),
      100,
      `expected 100% for source_type=${source_type} even when prior manual progress was 35%`,
    )
    assert.equal(
      resolveProgressPercent({ source_type, status: 'verified', progress_percent: 50 }, ORG_STATUSES),
      100,
      `expected 100% for verified source_type=${source_type}`,
    )
    assert.equal(
      resolveProgressPercent({ source_type, status: 'closed', progress_percent: 25 }, ORG_STATUSES),
      100,
      `expected 100% for closed source_type=${source_type}`,
    )
  }
})

test('resolveProgressPercent preserves manual progress and status fallbacks for open statuses', () => {
  assert.equal(
    resolveProgressPercent({ source_type: 'approved_work_request', status: 'started', progress_percent: null }, ORG_STATUSES),
    35,
  )
  assert.equal(
    resolveProgressPercent({ source_type: 'approved_work_request', status: 'in_progress', progress_percent: 68 }, ORG_STATUSES),
    68,
  )
  assert.equal(
    resolveProgressPercent({ source_type: 'preventive_maintenance', status: 'returned_rework', progress_percent: null }, ORG_STATUSES),
    25,
  )
})

test('isCompletedProgressStatus identifies completion and terminal statuses only', () => {
  assert.equal(isCompletedProgressStatus('completed', ORG_STATUSES), true)
  assert.equal(isCompletedProgressStatus('verified', ORG_STATUSES), true)
  assert.equal(isCompletedProgressStatus('closed', ORG_STATUSES), true)
  assert.equal(isCompletedProgressStatus('archived_done', ORG_STATUSES), true)
  assert.equal(isCompletedProgressStatus('started', ORG_STATUSES), false)
  assert.equal(isCompletedProgressStatus('in_progress', ORG_STATUSES), false)
  assert.equal(isCompletedProgressStatus('returned_rework', ORG_STATUSES), false)
})

test('lifecycleProgressPatchForTransition sets 100 on completion and resets auto-100 on rework', () => {
  assert.equal(
    lifecycleProgressPatchForTransition({
      previousStatus: 'started',
      nextStatus: 'completed',
      existingProgressPercent: 35,
      statuses: ORG_STATUSES,
    }),
    100,
  )
  assert.equal(
    lifecycleProgressPatchForTransition({
      previousStatus: 'completed',
      nextStatus: 'returned_rework',
      existingProgressPercent: 100,
      statuses: ORG_STATUSES,
    }),
    null,
  )
  assert.equal(
    lifecycleProgressPatchForTransition({
      previousStatus: 'started',
      nextStatus: 'in_progress',
      existingProgressPercent: 40,
      statuses: ORG_STATUSES,
    }),
    undefined,
  )
  assert.equal(
    lifecycleProgressPatchForTransition({
      previousStatus: 'completed',
      nextStatus: 'completed',
      existingProgressPercent: 100,
      statuses: ORG_STATUSES,
    }),
    undefined,
  )
  assert.equal(
    lifecycleProgressPatchForTransition({
      previousStatus: 'completed',
      nextStatus: 'completed',
      existingProgressPercent: 35,
      statuses: ORG_STATUSES,
    }),
    100,
  )
})
