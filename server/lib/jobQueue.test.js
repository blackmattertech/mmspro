import test from 'node:test'
import assert from 'node:assert/strict'
import { runInBackground } from './jobQueue.js'

function waitFor(check, timeoutMs = 1000) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (check()) return resolve()
      if (Date.now() - started > timeoutMs) return reject(new Error('timed out'))
      setTimeout(tick, 5)
    }
    tick()
  })
}

test('runInBackground runs the task off the request path', async () => {
  delete process.env.VERCEL
  let ran = false
  runInBackground(async () => { ran = true })
  await waitFor(() => ran)
})

test('runInBackground on Vercel still runs the task and swallows errors', async () => {
  process.env.VERCEL = '1'
  try {
    let ran = false
    runInBackground(async () => { throw new Error('boom') })
    runInBackground(async () => { ran = true })
    await waitFor(() => ran)
  } finally {
    delete process.env.VERCEL
  }
})
