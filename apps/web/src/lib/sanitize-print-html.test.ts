import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  sanitizeInlineStyle,
  sanitizePrintHtml,
  sanitizeSafeUrl,
} from './sanitize-print-html';

test('escapeHtml escapes all HTML metacharacters', () => {
  assert.equal(
    escapeHtml(`<script>alert("xss" & '1')</script>`),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;',
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(12345), '12345');
});

test('sanitizeInlineStyle preserves print layout properties and template placeholders', () => {
  const input =
    'font-family:Arial,sans-serif;font-size:12px;color:{{statusColor}};border-bottom:2px solid #667eea;display:flex;justify-content:space-between';
  const output = sanitizeInlineStyle(input);
  assert.equal(
    output,
    'font-family: Arial,sans-serif; font-size: 12px; color: {{statusColor}}; border-bottom: 2px solid #667eea; display: flex; justify-content: space-between',
  );
});

test('sanitizeInlineStyle blocks expression(), url(), javascript:, comments, escapes, and overlay positioning', () => {
  assert.equal(sanitizeInlineStyle('width: expression(alert(1))'), '');
  assert.equal(sanitizeInlineStyle('width: ex/*bypass*/pression(alert(1))'), '');
  assert.equal(sanitizeInlineStyle('width: e\\78 pression(alert(1))'), '');
  assert.equal(sanitizeInlineStyle('background: url(javascript:alert(1))'), '');
  assert.equal(sanitizeInlineStyle('background-image: url(https://evil.test/x.png)'), '');
  assert.equal(sanitizeInlineStyle('position: fixed; z-index: 9999; color: #111'), 'color: #111');
  assert.equal(
    sanitizeInlineStyle('behavior: url(xss.htc); -moz-binding: url(x.xml); font-weight: 700'),
    'font-weight: 700',
  );
});

test('sanitizeSafeUrl enforces strict protocol allowlists for href and src', () => {
  assert.equal(
    sanitizeSafeUrl('href', 'https://example.com/receipt'),
    'https://example.com/receipt',
  );
  assert.equal(sanitizeSafeUrl('href', 'mailto:shop@example.com'), 'mailto:shop@example.com');
  assert.equal(sanitizeSafeUrl('href', 'tel:0901234567'), 'tel:0901234567');
  assert.equal(sanitizeSafeUrl('href', '/orders/123'), '/orders/123');
  assert.equal(sanitizeSafeUrl('href', 'javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('href', '  java\tscript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('href', 'vbscript:msgbox(1)'), null);
  assert.equal(sanitizeSafeUrl('href', 'data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeUrl('href', '//evil.test/phish'), null);

  assert.equal(
    sanitizeSafeUrl('src', 'https://cdn.example.com/logo.png'),
    'https://cdn.example.com/logo.png',
  );
  assert.equal(sanitizeSafeUrl('src', '/images/logo.png'), '/images/logo.png');
  assert.equal(
    sanitizeSafeUrl('src', 'data:image/png;base64,iVBORw0KGgo='),
    'data:image/png;base64,iVBORw0KGgo=',
  );
  assert.equal(
    sanitizeSafeUrl('src', 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+'),
    null,
  );
  assert.equal(sanitizeSafeUrl('src', 'data:text/html;base64,PHNjcmlwdD4='), null);
  assert.equal(sanitizeSafeUrl('src', 'javascript:alert(1)'), null);
});

test('sanitizePrintHtml fails closed on SSR / non-DOM runtimes', () => {
  assert.equal(sanitizePrintHtml('<script>alert(1)</script><div>Hello</div>'), '');
  assert.equal(sanitizePrintHtml(''), '');
});
