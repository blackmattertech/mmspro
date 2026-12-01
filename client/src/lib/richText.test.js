import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  isRichTextEmpty,
  looksLikeHtml,
  plainTextFromRich,
  richTextLength,
  sanitizeRichText,
} from './richText.js'

test('looksLikeHtml detects markup', () => {
  assert.equal(looksLikeHtml('<p>Hello</p>'), true)
  assert.equal(looksLikeHtml('Hello world'), false)
  assert.equal(looksLikeHtml('temp <a and > b'), false)
})

test('plainTextFromRich strips tags and keeps readable text', () => {
  assert.equal(plainTextFromRich('<p>Hello <strong>world</strong></p>'), 'Hello world')
  assert.equal(plainTextFromRich('Plain notes'), 'Plain notes')
  assert.equal(plainTextFromRich('<ul><li>One</li><li>Two</li></ul>'), 'One\nTwo')
  assert.equal(plainTextFromRich('<p>Don&#39;t &amp; won&apos;t</p>'), "Don't & won't")
  assert.equal(plainTextFromRich('Pump &amp; Motor'), 'Pump & Motor')
  assert.equal(plainTextFromRich('<p>&amp;lt;tag&amp;gt;</p>'), '&lt;tag&gt;')
  assert.equal(plainTextFromRich('temp <a and > b'), 'temp <a and > b')
})

test('rich text emptiness and length ignore markup', () => {
  assert.equal(isRichTextEmpty('<p></p>'), true)
  assert.equal(isRichTextEmpty('<p><br></p>'), true)
  assert.equal(richTextLength('<p>abc</p>'), 3)
})

test('sanitizeRichText keeps bold/italic/underline; strips link highlight and size', () => {
  const input = [
    '<p>',
    '<strong>Bold</strong> ',
    '<em>Italic</em> ',
    '<u>Under</u> ',
    '<a href="https://example.com">Link</a> ',
    '<mark>Highlight</mark> ',
    '<span style="font-size: 22px">Large</span>',
    '</p>',
  ].join('')
  const cleaned = sanitizeRichText(input)
  assert.match(cleaned, /<(strong|b)>Bold<\/(strong|b)>/i)
  assert.match(cleaned, /<em>Italic<\/em>/)
  assert.match(cleaned, /<u>Under<\/u>/)
  assert.doesNotMatch(cleaned, /<a\b/i)
  assert.doesNotMatch(cleaned, /<mark\b/i)
  assert.doesNotMatch(cleaned, /font-size/i)
  assert.doesNotMatch(cleaned, /<span\b/i)
  assert.match(cleaned, /Link/)
  assert.match(cleaned, /Highlight/)
  assert.match(cleaned, /Large/)
})

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const editorSource = readFileSync(
  path.join(srcDir, 'components/shared/RichTextEditor.jsx'),
  'utf8',
)

function listJsx(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) out.push(...listJsx(full))
    else if (name.endsWith('.jsx')) out.push(full)
  }
  return out
}

test('RichTextEditor disables markdown input and paste rules', () => {
  assert.match(editorSource, /enableInputRules:\s*false/)
  assert.match(editorSource, /enablePasteRules:\s*false/)
})

test('RichTextEditor setContent uses TipTap 3 options so prefilled values are not echoed away', () => {
  assert.match(editorSource, /setContent\([^)]*\{\s*emitUpdate:\s*false\s*\}/)
  assert.doesNotMatch(editorSource, /setContent\([^)]*,\s*false\s*\)/)
})

test('RichTextEditor disables every StarterKit auto-format extension', () => {
  const kit = editorSource.match(/StarterKit\.configure\(\{([\s\S]*?)\}\)/)
  assert.ok(kit, 'StarterKit.configure block not found')
  for (const key of ['bold', 'italic', 'underline', 'link', 'strike', 'code', 'heading']) {
    assert.match(kit[1], new RegExp(`\\b${key}:\\s*false`), `StarterKit ${key} must be false`)
  }
})

test('RichTextEditor marks only parse explicit tags, never CSS styles', () => {
  assert.match(editorSource, /parseHTML\(\)\s*\{\s*return \[\{ tag: 'u' \}\]/)
  assert.match(editorSource, /parseHTML\(\)\s*\{\s*return \[\{ tag: 'strong' \}, \{ tag: 'b' \}\]/)
  assert.match(editorSource, /parseHTML\(\)\s*\{\s*return \[\{ tag: 'em' \}, \{ tag: 'i' \}\]/)
})

test('toolbar buttons ignore clicks not preceded by a press on the button itself', () => {
  assert.match(editorSource, /pressedRef/)
  assert.match(editorSource, /if \(!pressed\)\s*\{\s*event\.preventDefault\(\)\s*return/)
})

test('no <label> directly wraps a rich text SpellcheckInput', () => {
  // A <label> forwards clicks to its first button (Bold in the toolbar) and toggles it.
  const offenders = []
  for (const file of listJsx(srcDir)) {
    const source = readFileSync(file, 'utf8')
    const labelBlocks = source.matchAll(/<label\b[^>]*>(?:(?!<\/label>)[\s\S])*<\/label>/g)
    for (const block of labelBlocks) {
      if (/<SpellcheckInput\b[^>]*\brichText\b/.test(block[0])) {
        offenders.push(path.relative(srcDir, file))
        break
      }
    }
  }
  assert.deepEqual(offenders, [])
})

test('rich text fields wrapped by local helpers do not render a <label>', () => {
  for (const [file, helper] of [
    ['components/tasks/TaskForm.jsx', 'FormField'],
    ['components/workorders/WorkOrderLifecyclePanel.jsx', 'Field'],
  ]) {
    const source = readFileSync(path.join(srcDir, file), 'utf8')
    const calls = source.matchAll(new RegExp(`<${helper}\\b(?:(?!<\\/${helper}>)[\\s\\S])*?<\\/${helper}>`, 'g'))
    for (const call of calls) {
      if (/<SpellcheckInput\b[^>]*\brichText\b/.test(call[0])) {
        assert.match(call[0], /\bas="div"/, `${file}: ${helper} with rich text must use as="div"`)
      }
    }
  }
})
