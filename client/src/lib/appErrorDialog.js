const ERROR_SELECTOR = [
  '.wo-alert--error',
  '.company-error',
  '.company-alert:not(.company-alert--success):not(.company-alert--warning)',
  '.admin-modal__error',
  '.admin-alert:not(.admin-alert--success):not([data-app-error-skip])',
  '.login-form__error',
  '.wo-progress-editor__error',
  '.equipment-scanner__error',
  '.ae-panel__error',
  '.wr-timeline__file-error',
].join(',')

let lastReported = { text: '', at: 0 }

/** One sound and one dialog when the same message is reported twice in a burst. */
export function shouldReportError(text, now = Date.now()) {
  const trimmed = String(text || '').replace(/\s+/g, ' ').trim()
  if (!trimmed) return false
  if (lastReported.text === trimmed && now - lastReported.at < 800) return false
  lastReported.text = trimmed
  lastReported.at = now
  return true
}

export function resetReportedError() {
  lastReported = { text: '', at: 0 }
}

/** A single line stays the message. Several lines become the dialog list. */
export function presentErrorText(text) {
  const lines = String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length <= 1) {
    return { title: 'Something went wrong', message: lines[0] || '', details: [] }
  }
  return {
    title: 'Something went wrong',
    message: 'Please fix the following.',
    details: lines,
  }
}

export function collectPageErrors(root = document) {
  if (!root?.querySelectorAll) return []
  const found = []
  root.querySelectorAll(ERROR_SELECTOR).forEach((node) => {
    if (node.closest('.error-alert-overlay, .error-alert-modal, .limit-exceeded-card')) return
    const text = String(node.textContent || '').replace(/\s+/g, ' ').trim()
    if (!text) return
    if (node.dataset.appErrorText === text) return
    found.push({ node, text })
  })
  return found
}
