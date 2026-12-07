import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { plainTextFromRich } from './richText.js'

const dir = dirname(fileURLToPath(import.meta.url))

describe('reportService rich text', () => {
  it('imports plainTextFromRich for WO/WR report row mapping', () => {
    const src = readFileSync(join(dir, 'reportService.js'), 'utf8')
    assert.match(
      src,
      /import\s*\{[^}]*\bplainTextFromRich\b[^}]*\}\s*from\s*['"]\.\/richText\.js['"]/,
      'reportService.js must import plainTextFromRich; otherwise wo-completion and related reports throw ReferenceError at runtime',
    )
    assert.match(src, /plainTextFromRich\(/)
  })

  it('strips HTML used in completion report text fields', () => {
    assert.equal(plainTextFromRich('<p>Leak <strong>fixed</strong></p>'), 'Leak fixed')
    assert.equal(plainTextFromRich('Already plain'), 'Already plain')
  })
})
