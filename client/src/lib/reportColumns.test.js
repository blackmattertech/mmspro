import test from 'node:test'
import assert from 'node:assert/strict'
import { formatReportCell } from './reportColumns.js'

test('formatReportCell strips rich-text HTML tags and returns dash for empty HTML', () => {
  const html = '<p>Work request approved. Work order <strong>WO-MECMAI-261201-0001</strong> generated.</p>'
  const expected = 'Work request approved. Work order WO-MECMAI-261201-0001 generated.'
  assert.equal(formatReportCell('job_description', html), expected)
  assert.equal(formatReportCell('root_cause', html), expected)
  assert.equal(formatReportCell('action_taken', html), expected)
  assert.equal(formatReportCell('remarks', '<p>Don&#39;t skip &amp; verify</p>'), "Don't skip & verify")
  assert.equal(formatReportCell('remarks', '<p><br></p>'), '—')
  assert.equal(formatReportCell('field:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', '<p>Line 1</p><p>Line 2</p>'), 'Line 1\nLine 2')
})
