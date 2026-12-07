import test from 'node:test'
import assert from 'node:assert/strict'
import {
  breakdownFlagForJobNature,
  diffWorkRequestFields,
  formatChangeMessage,
  resolveAssignmentNatureChange,
  resolveWorkRequestEditMode,
} from './workRequestEditRules.js'

const base = { status: 'pending_approval', requestedBy: 'u1', profileId: 'u1', isOrgAdmin: false }

test('requester can edit a submitted request while nobody is assigned', () => {
  const result = resolveWorkRequestEditMode({ ...base, assigneeCount: 0 })
  assert.equal(result.allowed, true)
  assert.equal(result.mode, 'submitted')
})

test('approved request with a linked work order stays editable until an assignee exists', () => {
  assert.equal(resolveWorkRequestEditMode({ ...base, status: 'approved', assigneeCount: 0 }).allowed, true)
  const locked = resolveWorkRequestEditMode({ ...base, status: 'approved', assigneeCount: 1 })
  assert.equal(locked.allowed, false)
  assert.match(locked.reason, /technician/i)
})

test('drafts keep their existing rule and ignore assignees', () => {
  const result = resolveWorkRequestEditMode({ ...base, status: 'draft', assigneeCount: 0 })
  assert.deepEqual([result.allowed, result.mode], [true, 'draft'])
})

test('other people and finished requests cannot edit', () => {
  assert.equal(resolveWorkRequestEditMode({ ...base, profileId: 'u2' }).allowed, false)
  assert.equal(resolveWorkRequestEditMode({ ...base, status: 'rejected' }).allowed, false)
  assert.equal(resolveWorkRequestEditMode({ ...base, profileId: 'admin', isOrgAdmin: true }).allowed, true)
})

test('job nature change to Breakdown sets the flag and away from it clears it', () => {
  const toBreakdown = resolveAssignmentNatureChange({
    currentJobNature: 'Preventive',
    currentPriority: 'medium',
    nextJobNature: 'Breakdown',
    nextPriority: 'medium',
    currentIsBreakdown: false,
  })
  assert.equal(toBreakdown.isBreakdown, true)
  assert.equal(toBreakdown.breakdownChanged, true)
  assert.deepEqual(toBreakdown.changes.map((c) => c.key), ['job_nature'])

  const away = resolveAssignmentNatureChange({
    currentJobNature: 'Breakdown',
    currentPriority: 'medium',
    nextJobNature: 'Corrective',
    nextPriority: 'high',
    currentIsBreakdown: true,
  })
  assert.equal(away.isBreakdown, false)
  assert.equal(away.breakdownChanged, true)
  assert.deepEqual(away.changes.map((c) => c.key), ['job_nature', 'priority'])
})

test('assignment without job nature input keeps the request value', () => {
  const same = resolveAssignmentNatureChange({
    currentJobNature: 'Breakdown',
    currentPriority: 'low',
    nextPriority: 'low',
    currentIsBreakdown: true,
  })
  assert.equal(same.jobNature, 'Breakdown')
  assert.equal(same.isBreakdown, true)
  assert.equal(same.changes.length, 0)
})

test('breakdown flag falls back only when no job nature is set', () => {
  assert.equal(breakdownFlagForJobNature('breakdown'), true)
  assert.equal(breakdownFlagForJobNature('Routine', true), false)
  assert.equal(breakdownFlagForJobNature('', true), true)
})

test('change message lists from and to values', () => {
  const changes = diffWorkRequestFields(
    { priority: 'low', short_description: 'Leak' },
    { priority: 'high', short_description: 'Leak' },
  )
  assert.equal(changes.length, 1)
  assert.equal(
    formatChangeMessage('Request edited.', changes),
    'Request edited. Priority: low → high',
  )
  assert.equal(formatChangeMessage('x', []), '')
})

test('diffWorkRequestFields strips rich-text HTML before diffing and clipping', () => {
  const same = diffWorkRequestFields(
    { problem_description: '<p>Seal leak</p>' },
    { problem_description: 'Seal leak' },
  )
  assert.equal(same.length, 0)

  const changed = diffWorkRequestFields(
    { problem_description: '<p>Old <strong>issue</strong></p>' },
    { problem_description: '<p>New <em>fix</em></p>' },
  )
  assert.equal(changed.length, 1)
  assert.equal(changed[0].from, 'Old issue')
  assert.equal(changed[0].to, 'New fix')
  assert.equal(
    formatChangeMessage('Request edited.', changed),
    'Request edited. Detailed description: Old issue → New fix',
  )
})
