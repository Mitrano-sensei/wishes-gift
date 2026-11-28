import DOMPurify from 'dompurify';

/** Editor font whitelist. Keep in sync with the Google Fonts link in index.html.
 * Bare family names: Quill's font style attributor strips quotes, so a fallback list would not match. */
export const FONTS = ['Playfair Display', 'Dancing Script', 'Caveat', 'Lora'];

/** Small, large, huge. Normal size carries no style. */
export const SIZES = ['0.85em', '1.25em', '1.6em'];

// Outside a browser (unit tests) DOMPurify is unsupported and has no addHook.
if (DOMPurify.isSupported) {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener');
    }
  });
}

/** Author-written HTML still passes through here before `{@html}`. */
export function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 's', 'a', 'span', 'ol', 'ul', 'li', 'h2', 'h3'],
    ALLOWED_ATTR: ['href', 'style', 'target', 'rel'],
  });
}

/** Quill gives `<p></p>` for an empty editor. */
export function isEmptyHtml(html: string): boolean {
  return !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
}
