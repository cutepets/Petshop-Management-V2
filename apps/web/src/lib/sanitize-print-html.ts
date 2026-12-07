import DOMPurify, {
  type Config as DOMPurifyConfig,
  type DOMPurify as DOMPurifyInstance,
} from 'dompurify';

/**
 * Escapes untrusted plain text before interpolating into HTML strings
 * (e.g., print documents written via `document.write`).
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Strict allowlist of HTML tags needed for thermal/A4/A5 print templates.
 * Excludes all executable/embedded/form/SVG/style tags.
 */
export const PRINT_ALLOWED_TAGS: readonly string[] = [
  'div',
  'span',
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'small',
  'sub',
  'sup',
  'mark',
  'pre',
  'code',
  'blockquote',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
  'colgroup',
  'col',
  'img',
  'a',
  'header',
  'footer',
  'section',
  'article',
  'main',
  'aside',
  'figure',
  'figcaption',
];

export const PRINT_FORBID_TAGS: readonly string[] = [
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'link',
  'meta',
  'base',
  'noscript',
  'template',
  'audio',
  'video',
  'source',
  'track',
  'canvas',
  'portal',
];

export const PRINT_ALLOWED_ATTR: readonly string[] = [
  'class',
  'style',
  'title',
  'dir',
  'lang',
  'colspan',
  'rowspan',
  'scope',
  'headers',
  'align',
  'valign',
  'width',
  'height',
  'border',
  'cellpadding',
  'cellspacing',
  'src',
  'alt',
  'href',
  'target',
  'rel',
];

const ALLOWED_CSS_PROPERTIES = new Set<string>([
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'text-decoration',
  'white-space',
  'word-break',
  'overflow-wrap',
  'color',
  'background',
  'background-color',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-width',
  'border-style',
  'border-radius',
  'border-collapse',
  'border-spacing',
  'display',
  'flex',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'align-self',
  'gap',
  'row-gap',
  'column-gap',
  'grid',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column',
  'grid-row',
  'vertical-align',
  'box-sizing',
  'opacity',
  'visibility',
  'list-style',
  'list-style-type',
  'table-layout',
  'page-break-before',
  'page-break-after',
  'page-break-inside',
  'break-before',
  'break-after',
  'break-inside',
  'object-fit',
  'float',
  'clear',
  'overflow',
  'overflow-x',
  'overflow-y',
]);

const DANGEROUS_CSS_VALUE_PATTERN =
  /(?:expression\s*\(|url\s*\(|javascript\s*:|vbscript\s*:|data\s*:|@import|behavior\s*:|-moz-binding|-webkit-binding|-o-link|\\|\/\*|\*\/|[<>])/i;

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function stripAsciiWhitespaceAndControl(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      result += value[i];
    }
  }
  return result;
}

/**
 * Sanitizes an inline CSS `style` attribute value for print templates.
 * Strips CSS comments, rejects backslash escapes, control characters, and dangerous functions
 * (`expression()`, `url()`, `javascript:`, `vbscript:`, `data:`, `@import`, `behavior`),
 * and keeps only allowlisted print/layout CSS properties.
 */
export function sanitizeInlineStyle(rawStyle: string): string {
  if (!rawStyle) return '';

  const withoutComments = rawStyle.replace(/\/\*[\s\S]*?\*\//g, '');
  const safeDeclarations: string[] = [];

  for (const declaration of withoutComments.split(';')) {
    const colonIdx = declaration.indexOf(':');
    if (colonIdx <= 0) continue;

    const property = declaration.slice(0, colonIdx).trim().toLowerCase();
    const value = declaration.slice(colonIdx + 1).trim();

    if (!property || !value) continue;
    if (!ALLOWED_CSS_PROPERTIES.has(property)) continue;
    if (hasControlCharacter(value) || DANGEROUS_CSS_VALUE_PATTERN.test(value)) continue;

    safeDeclarations.push(`${property}: ${value}`);
  }

  return safeDeclarations.join('; ');
}

const SAFE_HREF_PROTOCOL_PATTERN = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i;
const SAFE_IMG_URL_PATTERN = /^(?:https?:\/\/|\/(?!\/))/i;
const SAFE_IMG_DATA_URI_PATTERN = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i;

/**
 * Validates `href` and `src` attribute URLs against a strict protocol allowlist.
 * Blocks `javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`, etc.
 */
export function sanitizeSafeUrl(attrName: 'href' | 'src', rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  // Remove ASCII whitespace and control characters before checking scheme to defeat obfuscation
  // such as `java\tscript:` or ` \x01javascript:`.
  const normalized = stripAsciiWhitespaceAndControl(trimmed);
  if (!normalized) return null;

  if (attrName === 'href') {
    return SAFE_HREF_PROTOCOL_PATTERN.test(normalized) ? trimmed : null;
  }

  return SAFE_IMG_URL_PATTERN.test(normalized) || SAFE_IMG_DATA_URI_PATTERN.test(normalized)
    ? trimmed
    : null;
}

const PRINT_URI_SAFE_ATTR: readonly string[] = [
  'dir',
  'lang',
  'colspan',
  'rowspan',
  'scope',
  'headers',
  'align',
  'valign',
  'width',
  'height',
  'border',
  'cellpadding',
  'cellspacing',
  'target',
  'rel',
];

const PRINT_PURIFY_CONFIG: DOMPurifyConfig = {
  ALLOWED_TAGS: [...PRINT_ALLOWED_TAGS],
  FORBID_TAGS: [...PRINT_FORBID_TAGS],
  ALLOWED_ATTR: [...PRINT_ALLOWED_ATTR],
  ADD_URI_SAFE_ATTR: [...PRINT_URI_SAFE_ATTR],
  ALLOWED_NAMESPACES: ['http://www.w3.org/1999/xhtml'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  WHOLE_DOCUMENT: false,
  RETURN_DOM: false,
  RETURN_DOM_FRAGMENT: false,
};

let printPurifier: DOMPurifyInstance | null = null;

function getPrintPurifier(): DOMPurifyInstance | null {
  if (typeof window === 'undefined') return null;
  if (printPurifier) return printPurifier;

  const instance = DOMPurify(window);
  if (!instance.isSupported) return null;

  instance.addHook('uponSanitizeAttribute', (_node, data) => {
    const attrName = data.attrName.toLowerCase();

    // Defense-in-depth: never allow inline event handlers.
    if (attrName.startsWith('on')) {
      data.keepAttr = false;
      return;
    }

    if (attrName === 'style') {
      const cleanedStyle = sanitizeInlineStyle(data.attrValue);
      if (!cleanedStyle) {
        data.keepAttr = false;
      } else {
        data.attrValue = cleanedStyle;
      }
      return;
    }

    if (attrName === 'href' || attrName === 'src') {
      const safeUrl = sanitizeSafeUrl(attrName, data.attrValue);
      if (!safeUrl) {
        data.keepAttr = false;
      } else {
        data.attrValue = safeUrl;
      }
      return;
    }

    if (attrName === 'target' && data.attrValue !== '_blank') {
      data.keepAttr = false;
    }
  });

  instance.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });

  printPurifier = instance;
  return printPurifier;
}

/**
 * Sanitizes HTML print templates for safe preview rendering (`dangerouslySetInnerHTML`)
 * and print output (`document.write`). Fails closed (`''`) on SSR / non-DOM runtimes.
 */
export function sanitizePrintHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';

  const purifier = getPrintPurifier();
  if (!purifier) return '';

  return purifier.sanitize(dirtyHtml, PRINT_PURIFY_CONFIG);
}
