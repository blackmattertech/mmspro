/** Re-export canonical rich-text helpers from vendored shared/richText.js. */
export {
  decodeHtmlEntities,
  looksLikeHtml,
  plainTextFromRich,
  richTextLength,
  isRichTextEmpty,
  RICH_TEXT_STORAGE_MAX,
} from '../shared/richText.js'
