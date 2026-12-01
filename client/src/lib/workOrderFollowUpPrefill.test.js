import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildWorkOrderFollowUpPrefill,
  followUpNavState,
  readFollowUpSource,
  matchPriorityId,
} from './workOrderFollowUpPrefill.js'
import { richTextLength } from './richText.js'
import { characterLimitError } from './textFieldLimits.js'

const LIMITS = { title: 100, short: 70, detailed: 250 }

const WO = {
  id: 'wo-1',
  wo_number: 'WO-0042',
  created_at: '2026-11-30T10:00:00.000Z',
  short_description: 'Power house breaker tripping',
  problem_description: '<p>Breaker trips every morning.</p><p>Smell of burning.</p>',
  priority: 'high',
  equipment_id: 'eq-1',
  assigned_location_id: 'loc-1',
  assigned_department_id: 'dep-1',
}

test('short description carries WO number; title does not', () => {
  const out = buildWorkOrderFollowUpPrefill(WO, LIMITS)
  assert.equal(out.short_description, 'WO-0042 · Power house breaker tripping')
  assert.equal(out.title, 'Power house breaker tripping')
  assert.doesNotMatch(out.title, /WO-0042/)
})

test('short description is clipped to the limit but keeps the WO number', () => {
  const out = buildWorkOrderFollowUpPrefill(
    { ...WO, short_description: 'x'.repeat(200) },
    LIMITS,
  )
  assert.equal(out.short_description.length, 70)
  assert.ok(out.short_description.startsWith('WO-0042 · '))
  assert.ok(out.short_description.endsWith('…'))
})

test('title is clipped to its own limit without a WO number', () => {
  const out = buildWorkOrderFollowUpPrefill({ ...WO, short_description: 'y'.repeat(300) }, LIMITS)
  assert.equal(out.title.length, 100)
  assert.doesNotMatch(out.title, /WO-/)
})

test('falls back to summary, then to first line of problem description', () => {
  const bySummary = buildWorkOrderFollowUpPrefill(
    { ...WO, short_description: '', summary: 'From summary' },
    LIMITS,
  )
  assert.equal(bySummary.short_description, 'WO-0042 · From summary')
  assert.equal(bySummary.title, 'From summary')

  const byProblem = buildWorkOrderFollowUpPrefill(
    { ...WO, short_description: '', summary: '' },
    LIMITS,
  )
  assert.equal(byProblem.short_description, 'WO-0042 · Breaker trips every morning.')
  assert.equal(byProblem.title, 'Breaker trips every morning.')
})

test('WO number alone seeds short description and reference, not title or detailed', () => {
  const out = buildWorkOrderFollowUpPrefill(
    { id: 'wo-2', wo_number: 'WO-7' },
    LIMITS,
  )
  assert.equal(out.short_description, 'WO-7')
  assert.equal(out.title, 'Follow-up')
  assert.equal(out.detailed_description, '<p>Follow-up</p>')
  assert.equal(out.reference.reference_number, 'WO-7')
})

test('detailed description falls back to the short description when the WO has no problem text', () => {
  const out = buildWorkOrderFollowUpPrefill(
    { ...WO, problem_description: '' },
    LIMITS,
  )
  assert.equal(out.detailed_description, '<p>Power house breaker tripping</p>')
  assert.doesNotMatch(out.detailed_description, /Work order:/)
  assert.ok(richTextLength(out.detailed_description) > 0)
})

test('detailed description is the WO detailed text only — no WO number line', () => {
  const out = buildWorkOrderFollowUpPrefill(WO, LIMITS)
  assert.equal(
    out.detailed_description,
    '<p>Breaker trips every morning.</p><p>Smell of burning.</p>',
  )
  assert.doesNotMatch(out.detailed_description, /WO-0042/)
  assert.doesNotMatch(out.detailed_description, /Work order:/)
})

test('plain-text problem descriptions keep their line breaks as paragraphs and are escaped', () => {
  const out = buildWorkOrderFollowUpPrefill(
    { ...WO, problem_description: 'Pressure < 5 bar\nLine two & more' },
    LIMITS,
  )
  assert.equal(
    out.detailed_description,
    '<p>Pressure &lt; 5 bar</p><p>Line two &amp; more</p>',
  )
})

test('detailed description never exceeds the visible character limit', () => {
  const out = buildWorkOrderFollowUpPrefill(
    { ...WO, problem_description: `<p>${'a'.repeat(400)}</p><p>${'b'.repeat(400)}</p>` },
    LIMITS,
  )
  assert.ok(richTextLength(out.detailed_description) <= 250)
  assert.equal(characterLimitError(out.detailed_description, 250), null)
  assert.doesNotMatch(out.detailed_description, /Work order:/)
  assert.ok(out.detailed_description.includes('…'))
})

test('tiny detailed limit still never overflows', () => {
  const out = buildWorkOrderFollowUpPrefill(WO, { ...LIMITS, detailed: 10 })
  assert.ok(richTextLength(out.detailed_description) <= 10)
})

test('carries classification, dates and the work order reference with WO number', () => {
  const out = buildWorkOrderFollowUpPrefill(WO, LIMITS)
  assert.equal(out.start_date, '2026-11-30')
  assert.equal(out.location_id, 'loc-1')
  assert.equal(out.department_id, 'dep-1')
  assert.equal(out.equipment_id, 'eq-1')
  assert.equal(out.priority, 'high')
  assert.deepEqual(out.reference, {
    reference_type: 'work_order',
    reference_number: 'WO-0042',
    reference_label: 'Power house breaker tripping',
    reference_entity_id: 'wo-1',
    reference_entity_type: 'work_order',
  })
})

test('matchPriorityId matches by name, case-insensitively', () => {
  const priorities = [
    { id: 'p1', name: 'Critical' },
    { id: 'p2', name: 'High' },
    { id: 'p3', name: 'Medium' },
  ]
  assert.equal(matchPriorityId(priorities, 'high'), 'p2')
  assert.equal(matchPriorityId(priorities, 'MEDIUM'), 'p3')
  assert.equal(matchPriorityId(priorities, 'low'), '')
  assert.equal(matchPriorityId(priorities, ''), '')
  assert.equal(matchPriorityId(null, 'high'), '')
})

test('readFollowUpSource prefers router state for the same work order', () => {
  const state = followUpNavState(WO)
  const source = readFollowUpSource({ state }, new URLSearchParams('work_order_id=wo-1&wo_number=OLD'))
  assert.equal(source.wo_number, 'WO-0042')
  assert.equal(source.problem_description, WO.problem_description)
})

test('readFollowUpSource ignores state for a different work order and falls back to URL params', () => {
  const state = followUpNavState(WO)
  const source = readFollowUpSource(
    { state },
    new URLSearchParams('work_order_id=wo-9&wo_number=WO-9&short_description=Hi&wo_date=2026-01-02&location_id=l9'),
  )
  assert.equal(source.id, 'wo-9')
  assert.equal(source.wo_number, 'WO-9')
  assert.equal(source.short_description, 'Hi')
  assert.equal(source.created_at, '2026-01-02')
  assert.equal(source.assigned_location_id, 'l9')
})

test('readFollowUpSource returns null without a work order id', () => {
  assert.equal(readFollowUpSource({ state: null }, new URLSearchParams('')), null)
})

test('TaskForm merges field updates into the latest state (no stale-snapshot overwrite)', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../components/tasks/TaskForm.jsx', import.meta.url), 'utf8')
  assert.match(source, /const setField = \(field, value\) => onChange\(\(prev\) => \(\{ \.\.\.prev, \[field\]: value \}\)\)/)
  assert.doesNotMatch(source, /onChange\(\{ \.\.\.values/)
})
