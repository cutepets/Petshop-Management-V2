import { createHash } from 'crypto';
import { AiOAuthService } from './ai-oauth.service';
import { GeminiOAuthAdapter } from './providers/gemini-oauth.adapter';
import { encryptSecret } from '../../common/utils/secret-box.util';

const actor = {
  userId: 'user-1',
  workspaceId: null,
  role: 'ADMIN',
  permissions: ['settings.app.update'],
};

function hash(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}

function makeDb() {
  return {
    aiProviderCredential: { findFirst: jest.fn(), update: jest.fn() },
    aiOAuthSession: { updateMany: jest.fn(), create: jest.fn(), findUnique: jest.fn() },
    activityLog: { create: jest.fn().mockResolvedValue({}) },
    systemConfig: { findFirst: jest.fn().mockResolvedValue(null) },
  } as any;
}

describe('AiOAuthService', () => {
  const originalClientId = process.env['AI_GEMINI_OAUTH_CLIENT_ID'];
  const originalClientSecret = process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'];
  const originalGoogleClientId = process.env['GOOGLE_AUTH_CLIENT_ID'];
  const originalGoogleClientSecret = process.env['GOOGLE_AUTH_CLIENT_SECRET'];

  afterEach(() => {
    jest.clearAllMocks();
    if (originalClientId === undefined) delete process.env['AI_GEMINI_OAUTH_CLIENT_ID'];
    else process.env['AI_GEMINI_OAUTH_CLIENT_ID'] = originalClientId;
    if (originalClientSecret === undefined) delete process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'];
    else process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'] = originalClientSecret;
    if (originalGoogleClientId === undefined) delete process.env['GOOGLE_AUTH_CLIENT_ID'];
    else process.env['GOOGLE_AUTH_CLIENT_ID'] = originalGoogleClientId;
    if (originalGoogleClientSecret === undefined) delete process.env['GOOGLE_AUTH_CLIENT_SECRET'];
    else process.env['GOOGLE_AUTH_CLIENT_SECRET'] = originalGoogleClientSecret;
  });

  it('reports account-login capability without treating API-key providers as OAuth providers', async () => {
    delete process.env['AI_GEMINI_OAUTH_CLIENT_ID'];
    delete process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'];
    delete process.env['GOOGLE_AUTH_CLIENT_ID'];
    delete process.env['GOOGLE_AUTH_CLIENT_SECRET'];
    const service = new AiOAuthService(
      makeDb(),
      { get: jest.fn() } as any,
      new GeminiOAuthAdapter(),
    );

    await expect(service.listCapabilities()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'gemini',
          accountLoginSupported: true,
          configured: false,
        }),
        expect.objectContaining({
          provider: 'openai',
          accountLoginSupported: false,
          configured: false,
          message: expect.stringContaining('API key'),
        }),
      ]),
    );
  });

  it('reuses the existing Google OAuth client env for Gemini when AI-specific values are absent', async () => {
    delete process.env['AI_GEMINI_OAUTH_CLIENT_ID'];
    delete process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'];
    process.env['GOOGLE_AUTH_CLIENT_ID'] = 'google-client-id';
    process.env['GOOGLE_AUTH_CLIENT_SECRET'] = 'google-client-secret';

    const service = new AiOAuthService(
      makeDb(),
      { get: jest.fn() } as any,
      new GeminiOAuthAdapter(),
    );

    await expect(service.listCapabilities()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'gemini',
          accountLoginSupported: true,
          configured: true,
          message: 'OAuth san sang',
        }),
      ]),
    );
  });

  it('reads the encrypted Google OAuth client configured in system settings', async () => {
    delete process.env['AI_GEMINI_OAUTH_CLIENT_ID'];
    delete process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'];
    delete process.env['GOOGLE_AUTH_CLIENT_ID'];
    delete process.env['GOOGLE_AUTH_CLIENT_SECRET'];
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'oauth-test-secret';
    const db = makeDb();
    db.systemConfig.findFirst.mockResolvedValue({
      googleAuthClientId: 'stored-google-client-id',
      googleAuthClientSecretEnc: encryptSecret('stored-google-client-secret'),
    });
    const service = new AiOAuthService(db, { get: jest.fn() } as any, new GeminiOAuthAdapter());

    await expect(service.listCapabilities()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'gemini',
          accountLoginSupported: true,
          configured: true,
        }),
      ]),
    );
  });

  it('creates a short-lived server-side PKCE session without returning secrets', async () => {
    process.env['AI_GEMINI_OAUTH_CLIENT_ID'] = 'client-id';
    process.env['AI_GEMINI_OAUTH_CLIENT_SECRET'] = 'client-secret';
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'oauth-test-secret';
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue({
      id: 'credential-1',
      provider: 'gemini',
      authMethod: 'ACCOUNT_LOGIN',
      scope: 'USER',
      workspaceId: null,
      accountEmail: 'user@example.com',
    });
    const service = new AiOAuthService(db, { get: jest.fn() } as any, new GeminiOAuthAdapter());

    const result = await service.start(actor, 'credential-1');

    expect(result.status).toBe('AUTHORIZATION_REQUIRED');
    expect(result.authorizationUrl).toContain('code_challenge=');
    expect(result.authorizationUrl).toContain('state=');
    expect(result.authorizationUrl).not.toContain('client-secret');
    expect(db.aiOAuthSession.create.mock.calls[0][0].data).toMatchObject({
      credentialId: 'credential-1',
      provider: 'gemini',
    });
    expect(db.aiOAuthSession.create.mock.calls[0][0].data.stateHash).not.toBe(
      result.authorizationUrl,
    );
    expect(db.aiOAuthSession.create.mock.calls[0][0].data.codeVerifierEnc).not.toContain(
      'client-secret',
    );
  });

  it('exchanges a valid callback once and stores only encrypted OAuth tokens', async () => {
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'oauth-test-secret';
    const db = makeDb();
    const adapter = {
      provider: 'gemini',
      isConfigured: jest.fn().mockReturnValue(true),
      exchangeCode: jest.fn().mockResolvedValue({
        accessToken: 'access-token-secret',
        refreshToken: 'refresh-token-secret',
        expiresAt: new Date(Date.now() + 3600000),
        subject: 'google-subject',
        email: 'user@example.com',
        scopes: ['openid'],
      }),
      refresh: jest.fn(),
      revoke: jest.fn(),
    };
    const credential = {
      id: 'credential-1',
      provider: 'gemini',
      authMethod: 'ACCOUNT_LOGIN',
      scope: 'USER',
      workspaceId: null,
      model: 'gemini-2.5-flash',
      baseUrl: null,
      accountEmail: null,
    };
    db.aiOAuthSession.findUnique.mockResolvedValue({
      id: 'session-1',
      credentialId: 'credential-1',
      userId: 'user-1',
      provider: 'gemini',
      stateHash: hash('state-value'),
      codeVerifierEnc: encryptSecret('code-verifier'),
      nonceHash: hash('nonce-value'),
      redirectUri: 'http://localhost:3001/api/ai/oauth/gemini/callback',
      expiresAt: new Date(Date.now() + 600000),
      consumedAt: null,
      credential,
    });
    db.aiOAuthSession.updateMany.mockResolvedValue({ count: 1 });
    db.aiProviderCredential.update.mockResolvedValue(credential);
    const service = new AiOAuthService(
      db,
      {
        get: jest
          .fn()
          .mockReturnValue({ validateConnection: jest.fn().mockResolvedValue(undefined) }),
      } as any,
      adapter as any,
    );

    const result = await service.handleCallback('gemini', {
      code: 'authorization-code',
      state: 'state-value',
    });

    expect(result.redirectUrl).toContain('oauth=success');
    expect(adapter.exchangeCode).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'authorization-code',
        codeVerifier: 'code-verifier',
        nonceHash: hash('nonce-value'),
      }),
    );
    const update = db.aiProviderCredential.update.mock.calls[0][0];
    expect(update.data).toMatchObject({
      authStatus: 'CONNECTED',
      accountSubject: 'google-subject',
      accountEmail: 'user@example.com',
    });
    expect(update.data.encryptedAccessToken).not.toBe('access-token-secret');
    expect(update.data.encryptedRefreshToken).not.toBe('refresh-token-secret');
  });

  it('rejects an unknown callback state without touching credentials', async () => {
    const db = makeDb();
    db.aiOAuthSession.findUnique.mockResolvedValue(null);
    const service = new AiOAuthService(db, { get: jest.fn() } as any, new GeminiOAuthAdapter());

    const result = await service.handleCallback('gemini', { code: 'code', state: 'unknown-state' });

    expect(result.redirectUrl).toContain('OAUTH_STATE_INVALID');
    expect(db.aiProviderCredential.update).not.toHaveBeenCalled();
  });
});
