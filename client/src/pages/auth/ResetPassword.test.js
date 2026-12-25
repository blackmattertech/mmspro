import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'ResetPassword.jsx'), 'utf8')

test('reset page does not verify the one-time link on load', () => {
  const bootstrap = src.slice(src.indexOf('async function bootstrap'), src.indexOf('bootstrap()'))
  assert.doesNotMatch(
    bootstrap,
    /verifyOtp/,
    'Mail scanners and Outlook Safe Links open the URL before the user; verifying on load consumes the token',
  )
  assert.match(src, /confirmResetLink/)
  assert.match(src, /verifyOtp/)
})
