import { AiCredentialsService } from './ai-credentials.service';
import { encryptSecret } from '../../common/utils/secret-box.util';

const user = { userId: 'user-1', workspaceId: null };

function makeDb() {
  return {
    aiProviderCredential: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    aiDefinition: { findUnique: jest.fn() },
    activityLog: { create: jest.fn().mockResolvedValue({}) },
  } as any;
}

describe('AiCredentialsService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('stores encrypted keys and returns only a masked key', async () => {
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'credential-test-secret';
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue(null);
    db.aiProviderCredential.create.mockImplementation(async ({ data }: any) => ({
      id: 'credential-1',
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastValidatedAt: null,
    }));
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    const result = await service.create(user, { provider: 'openai', apiKey: 'sk-secret-key-1234' });

    expect(result.maskedApiKey).toBe('sk-s...1234');
    expect(result).not.toHaveProperty('apiKey');
    expect(db.aiProviderCredential.create.mock.calls[0][0].data.encryptedApiKey).not.toContain(
      'sk-secret-key-1234',
    );
  });

  it('stores account login state without requiring or exposing an API key', async () => {
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue(null);
    db.aiProviderCredential.create.mockImplementation(async ({ data }: any) => ({
      id: 'credential-account',
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastValidatedAt: null,
    }));
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    const result = await service.create(user, {
      provider: 'gemini',
      authMethod: 'ACCOUNT_LOGIN',
      accountEmail: 'user@example.com',
    });

    expect(db.aiProviderCredential.create.mock.calls[0][0].data).toMatchObject({
      authMethod: 'ACCOUNT_LOGIN',
      encryptedApiKey: null,
      accountEmail: 'user@example.com',
      authStatus: 'DISCONNECTED',
    });
    expect(result).toMatchObject({
      authMethod: 'ACCOUNT_LOGIN',
      accountEmail: 'user@example.com',
      authStatus: 'DISCONNECTED',
      maskedApiKey: null,
    });
  });

  it('keeps active definition lookup restricted to the actor scopes', async () => {
    const db = makeDb();
    db.aiProviderCredential.findMany.mockResolvedValue([]);
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    await service.listActiveDefinitions({ userId: 'user-1', workspaceId: 'workspace-1' });

    const where = db.aiProviderCredential.findMany.mock.calls[0][0].where;
    expect(where).toHaveProperty('AND');
    expect(where.AND).toHaveLength(2);
    expect(where.AND[0]).toMatchObject({
      OR: expect.arrayContaining([
        { userId: 'user-1', workspaceId: null, scope: 'USER' },
        { scope: 'SYSTEM', workspaceId: null },
        { scope: 'WORKSPACE', workspaceId: 'workspace-1' },
      ]),
    });
    expect(where.AND[1].OR).toEqual([
      { authMethod: 'API_KEY' },
      { authMethod: 'ACCOUNT_LOGIN', authStatus: 'CONNECTED' },
    ]);
  });

  it('does not allow testing another user credential', async () => {
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue(null);
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    await expect(service.test(user, 'foreign-credential')).rejects.toThrow('not found');
  });

  it('returns a normalized provider error without exposing credentials', async () => {
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'credential-test-secret';
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue({
      id: 'credential-1',
      userId: 'user-1',
      scope: 'USER',
      provider: 'mock',
      encryptedApiKey: encryptSecret('bad-key'),
    });
    const service = new AiCredentialsService(db, {
      get: jest
        .fn()
        .mockReturnValue({ validateConnection: jest.fn().mockRejectedValue(new Error('bad key')) }),
    } as any);

    const result = await service.test(user, 'credential-1');

    expect(result).toMatchObject({ success: false, code: 'PROVIDER_ERROR' });
    expect(result.message).toBe('bad key');
  });

  it('supports shared scopes only with the required context and permission', async () => {
    const db = makeDb();
    db.aiProviderCredential.findFirst.mockResolvedValue(null);
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    await expect(
      service.create(user, { provider: 'openai', apiKey: 'system-key', scope: 'SYSTEM' }),
    ).rejects.toThrow('Only an AI administrator');

    await expect(
      service.create(
        { ...user, role: 'ADMIN' },
        { provider: 'openai', apiKey: 'workspace-key', scope: 'WORKSPACE' },
      ),
    ).rejects.toThrow('Workspace context is required');
  });

  it('resolves the actor credential instead of the definition creator credential', async () => {
    process.env['APP_SECRET_ENCRYPTION_KEY'] = 'credential-test-secret';
    const db = makeDb();
    db.aiDefinition.findUnique.mockResolvedValue({
      id: 'definition-1',
      provider: 'openai',
      credential: {
        id: 'creator-key',
        userId: 'creator',
        scope: 'USER',
        provider: 'openai',
        enabled: true,
        encryptedApiKey: encryptSecret('creator-secret'),
      },
    });
    db.aiProviderCredential.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'actor-key',
        userId: 'user-1',
        scope: 'USER',
        provider: 'openai',
        enabled: true,
        encryptedApiKey: encryptSecret('actor-secret'),
        priority: 1,
      },
    ]);
    const service = new AiCredentialsService(db, { get: jest.fn() } as any);

    const result = await service.resolveForDefinition('definition-1', user, 'openai');

    expect(result?.credentialId).toBe('actor-key');
    expect(result?.credentials.apiKey).toBe('actor-secret');
    expect(db.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'AI_PROVIDER_CREDENTIAL_RESOLVED' }),
      }),
    );
  });
});
