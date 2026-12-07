import test from 'node:test'
import assert from 'node:assert/strict'
import { isRichTextEmpty, looksLikeHtml, plainTextFromRich, richTextLength } from './richText.js'
import { clipToLimit } from './textFieldLimits.js'

test('server plainTextFromRich strips HTML for PDF/CSV', () => {
  assert.equal(looksLikeHtml('<p>Hi</p>'), true)
  assert.equal(plainTextFromRich('<p>Root <em>cause</em></p>'), 'Root cause')
  assert.equal(plainTextFromRich('Already plain'), 'Already plain')
})

test('looksLikeHtml ignores math comparisons without real HTML tags', () => {
  assert.equal(looksLikeHtml('temp <a and > b'), false)
  assert.equal(looksLikeHtml('x < 10 and y > 5'), false)
  assert.equal(plainTextFromRich('temp <a and > b'), 'temp <a and > b')
})

test('plainTextFromRich decodes entities with and without HTML tags', () => {
  assert.equal(plainTextFromRich('<p>Don&#39;t &amp; won&apos;t&#x27;s</p>'), "Don't & won't's")
  assert.equal(plainTextFromRich('Pump &amp; Motor &#39;A&#39;'), "Pump & Motor 'A'")
  assert.equal(plainTextFromRich('<p>&amp;lt;tag&amp;gt;</p>'), '&lt;tag&gt;')
  assert.equal(plainTextFromRich('<p>Line 1&ndash;2 &mdash; ok</p>'), 'Line 1–2 — ok')
})

test('plainTextFromRich preserves block/list/table boundaries and length helpers', () => {
  assert.equal(plainTextFromRich('<ul><li>One</li><li>Two</li></ul>'), 'One\nTwo')
  assert.equal(plainTextFromRich('<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>'), 'A B\nC D')
  assert.equal(isRichTextEmpty('<p><br></p>'), true)
  assert.equal(richTextLength('<p>abc</p>'), 3)
})

test('clipToLimit measures visible text length for rich HTML and strips tags on soft clip', () => {
  const limits = { remarks: 20, short_description: 10 }
  const html = '<p><strong>1234567890</strong></p>'
  // Visible length is 10 <= 20 even though raw HTML is 34 chars
  assert.equal(clipToLimit(limits, 'remarks', html), html)
  // Soft clipping rich text should strip tags before slicing so it never leaves broken HTML
  assert.equal(clipToLimit(limits, 'short_description', '<p>Pump seal leakage detected</p>', { soft: true }), 'Pump seal ')
})
