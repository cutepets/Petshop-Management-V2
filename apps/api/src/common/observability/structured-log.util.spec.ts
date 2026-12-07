import { redactLogValue, structuredLog } from './structured-log.util.js';

describe('structured logging redaction', () => {
  it('redacts sensitive keys and bearer values', () => {
    const result = structuredLog('test.event', {
      requestId: 'request-1',
      authorization: 'Bearer very-secret-token',
      nested: { accessToken: 'oauth-secret' },
      message: 'Bearer another-secret-token',
    });

    expect(result).toContain('request-1');
    expect(result).not.toContain('very-secret-token');
    expect(result).not.toContain('oauth-secret');
    expect(redactLogValue({ password: 'secret' })).toEqual({ password: '[REDACTED]' });
  });
});
