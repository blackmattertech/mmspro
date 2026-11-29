import test from 'node:test'
import assert from 'node:assert/strict'
import {
  presentErrorText,
  resetReportedError,
  shouldReportError,
} from './appErrorDialog.js'

test('one error stays a single dialog message', () => {
  const presented = presentErrorText('Change the short description before saving.')
  assert.equal(presented.message, 'Change the short description before saving.')
  assert.deepEqual(presented.details, [])
})

test('several errors are listed together', () => {
  const presented = presentErrorText('Select a checklist.\nShort description is required.')
  assert.equal(presented.message, 'Please fix the following.')
  assert.deepEqual(presented.details, ['Select a checklist.', 'Short description is required.'])
})

test('the same error is not reported twice in the same moment', () => {
  resetReportedError()
  assert.equal(shouldReportError('Save failed', 1000), true)
  assert.equal(shouldReportError('Save failed', 1200), false)
  assert.equal(shouldReportError('Save failed', 2000), true)
  assert.equal(shouldReportError('   ', 2100), false)
})
