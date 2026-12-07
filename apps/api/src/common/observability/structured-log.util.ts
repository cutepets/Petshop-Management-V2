const SENSITIVE_KEY =
  /(?:api.?key|access.?token|refresh.?token|client.?secret|authorization|cookie|password|secret|token)/i;
const SENSITIVE_TEXT =
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+|\b(?:sk|rk|ghp|xoxb|AIza)[-_A-Za-z0-9]{12,}\b/gi;

export function redactLogValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replace(SENSITIVE_TEXT, '[REDACTED]');
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  if (depth > 6) return '[REDACTED]';
  if (Array.isArray(value)) return value.map((item) => redactLogValue(item, depth + 1));
  if (typeof value !== 'object') return String(value);

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactLogValue(item, depth + 1),
    ]),
  );
}

export function structuredLog(event: string, details: Record<string, unknown>) {
  return JSON.stringify(redactLogValue({ event, ...details }));
}
