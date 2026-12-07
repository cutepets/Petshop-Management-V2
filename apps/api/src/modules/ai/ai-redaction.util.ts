const SECRET_KEY =
  /^(?:apiKey|accessToken|refreshToken|clientSecret|codeVerifier|authorization|cookie|password|secret|token)$/i;
const SENSITIVE_TEXT =
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+|\b(?:sk|rk|ghp|xoxb|AIza)[-_A-Za-z0-9]{12,}\b/gi;

export function redactAiText(value: string) {
  return value.replace(SENSITIVE_TEXT, '[REDACTED]');
}

export function redactAiValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redactAiText(value);
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  if (depth > 8) return '[REDACTED]';
  if (Array.isArray(value)) return value.map((item) => redactAiValue(item, depth + 1));
  if (typeof value !== 'object') return String(value);

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) || key.toLowerCase().startsWith('encrypted')
        ? '[REDACTED]'
        : redactAiValue(item, depth + 1),
    ]),
  );
}
