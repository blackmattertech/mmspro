import DOMPurify from 'dompurify'
import {
  decodeHtmlEntities,
  isRichTextEmpty,
  looksLikeHtml,
  plainTextFromRich,
  RICH_TEXT_STORAGE_MAX,
  richTextLength,
} from '../../../shared/richText.js'

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u',
  'ul', 'ol', 'li',
]

const ALLOWED_ATTR = []

export {
  decodeHtmlEntities,
  looksLikeHtml,
  plainTextFromRich,
  richTextLength,
  isRichTextEmpty,
  RICH_TEXT_STORAGE_MAX,
}

/** Node/SSR fallback when DOMPurify has no window — strips tags outside the allow list. */
function sanitizeRichTextFallback(raw) {
  const allowed = new Set(ALLOWED_TAGS)
  return raw
    .replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (match, tagName) => {
      const tag = String(tagName || '').toLowerCase()
      if (!allowed.has(tag)) return ''
      // Drop attributes in fallback; DOMPurify handles this in the browser.
      if (tag === 'br') return '<br>'
      return match.startsWith('</') ? `</${tag}>` : `<${tag}>`
    })
    .replace(/\s+style\s*=\s*(['"]).*?\1/gi, '')
}

/** Sanitize editor HTML for safe storage/display. Plain text passes through. */
export function sanitizeRichText(value) {
  const raw = String(value ?? '')
  if (!raw) return ''
  if (!looksLikeHtml(raw)) return raw
  if (typeof window === 'undefined') {
    return sanitizeRichTextFallback(raw)
  }
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  })
}

/** Normalize empty TipTap docs to '' so DB stays clean. */
export function normalizeRichTextValue(value) {
  const sanitized = sanitizeRichText(value)
  if (isRichTextEmpty(sanitized)) return ''
  if (!looksLikeHtml(sanitized)) return sanitized
  return sanitized
}
