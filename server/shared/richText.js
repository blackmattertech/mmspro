/** Isomorphic rich-text helpers (no DOM). Single source of truth for API, exports, and UI. */

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
}

const ENTITY_RE = /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi

/**
 * Match genuine HTML tags (closing tags, simple/self-closing tags, or tags with attributes)
 * while ignoring non-HTML comparisons such as "temp <a and > b".
 */
const HTML_TAG_RE =
  /<\/[a-z][a-z0-9]*\s*>|<[a-z][a-z0-9]*\s*\/?>|<[a-z][a-z0-9]*(?:\s+[a-z_:][-a-z0-9_:.]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))+\s*\/?>/i

export function decodeHtmlEntities(value) {
  const raw = String(value ?? '')
  if (!raw || !raw.includes('&')) return raw
  return raw.replace(ENTITY_RE, (match, hex, dec, named) => {
    if (hex) {
      const code = Number.parseInt(hex, 16)
      if (Number.isFinite(code) && code >= 0x09 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    if (dec) {
      const code = Number.parseInt(dec, 10)
      if (Number.isFinite(code) && code >= 0x09 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    const lower = String(named || '').toLowerCase()
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)
      ? NAMED_ENTITIES[lower]
      : match
  })
}

export function looksLikeHtml(value) {
  return HTML_TAG_RE.test(String(value || ''))
}

/** Strip HTML tags and decode entities for limits, reports, PDF, CSV/XLSX, emails, and search. */
export function plainTextFromRich(value) {
  const raw = String(value ?? '')
  if (!raw) return ''
  if (!looksLikeHtml(raw)) {
    return decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim()
  }
  const stripped = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|tr|blockquote|pre|h[1-6])>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<[^>]+>/g, '')

  return decodeHtmlEntities(stripped)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export function richTextLength(value) {
  return plainTextFromRich(value).length
}

export function isRichTextEmpty(value) {
  return richTextLength(value) === 0
}

/** Raw HTML storage ceiling (visible text limits stay lower in validators). */
export const RICH_TEXT_STORAGE_MAX = 50000
