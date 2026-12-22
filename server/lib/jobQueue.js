import { waitUntil } from '@vercel/functions'

const queue = []
let processing = false

async function drainQueue() {
  if (processing) return
  processing = true
  try {
    while (queue.length) {
      const job = queue.shift()
      try {
        await job()
      } catch (err) {
        console.error('[jobQueue] job failed:', err)
      }
    }
  } finally {
    processing = false
  }
}

export function enqueueJob(job) {
  queue.push(job)
  setImmediate(drainQueue)
}

/**
 * Run work after the response. On Vercel the function is frozen once the
 * response is sent, so the task must be registered with waitUntil or it may never finish.
 */
export function runInBackground(task) {
  if (process.env.VERCEL) {
    const run = Promise.resolve()
      .then(task)
      .catch((err) => console.error('[jobQueue] job failed:', err))
    waitUntil(run)
    return
  }
  enqueueJob(task)
}
