import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@petshop/database';
import type { AiProviderCredentials } from '@petshop/shared';
import { DatabaseService } from '../../database/database.service.js';
import { getAuditContext } from '../../common/security/audit-context.js';
import { decryptSecret, encryptSecret } from '../../common/utils/secret-box.util.js';
import { AiProviderService } from './ai-provider.service.js';
import { AiOAuthService } from './ai-oauth.service.js';
import { normalizeAiError } from './ai.errors.js';
import { hasAnyActorPermission } from '../../common/security/permission-policy.util.js';
import type {
  AiCredentialResolution,
  AiCredentialAuthMethod,
  AiCredentialScope,
  AiCredentialUser,
  CreateAiProviderCredentialDto,
  ReorderAiProviderCredentialsDto,
  UpdateAiProviderCredentialDto,
} from './ai-credentials.types.js';

const CONNECTION_TIMEOUT_MS = 15_000;
const SHARED_SCOPES: AiCredentialScope[] = ['SYSTEM', 'WORKSPACE'];

@Injectable()
export class AiCredentialsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly providers: AiProviderService,
    @Optional() private readonly oauth?: AiOAuthService,
  ) {}

  private userScope(user: AiCredentialUser) {
    return { userId: user.userId, workspaceId: null, scope: 'USER' as const };
  }

  private sharedScope(user: AiCredentialUser, scope: AiCredentialScope) {
    if (scope === 'SYSTEM') return { scope: 'SYSTEM' as const, workspaceId: null };
    if (!user.workspaceId)
      throw new BadRequestException('Workspace context is required for a WORKSPACE credential');
    return { scope: 'WORKSPACE' as const, workspaceId: user.workspaceId };
  }

  private canManageShared(user: AiCredentialUser) {
    return hasAnyActorPermission(user, ['ai.manage_credentials']);
  }

  private normalizeScope(user: AiCredentialUser, requested?: AiCredentialScope) {
    const scope = requested ?? 'USER';
    if (!SHARED_SCOPES.includes(scope)) return { scope, workspaceId: null };
    if (!this.canManageShared(user))
      throw new ForbiddenException('Only an AI administrator can manage shared credentials');
    return this.sharedScope(user, scope);
  }

  private mask(value: string | null | undefined) {
    if (!value) return null;
    return value.length <= 8 ? '********' : `${value.slice(0, 4)}...${value.slice(-4)}`;
  }

  private present(credential: any) {
    const authMethod = (credential.authMethod ?? 'API_KEY') as AiCredentialAuthMethod;
    const key = authMethod === 'API_KEY' ? (decryptSecret(credential.encryptedApiKey) ?? '') : '';
    return {
      id: credential.id,
      provider: credential.provider,
      scope: credential.scope ?? 'USER',
      workspaceId: credential.workspaceId ?? null,
      definitionId: credential.definitionId ?? null,
      model: credential.model,
      baseUrl: credential.baseUrl,
      tokenLimit: credential.tokenLimit,
      priority: credential.priority ?? 1,
      enabled: credential.enabled,
      authMethod,
      accountEmail: credential.accountEmail ?? null,
      authStatus: credential.authStatus ?? (key ? 'CONFIGURED' : 'DISCONNECTED'),
      maskedApiKey: key ? this.mask(key) : null,
      accountSubjectMasked:
        authMethod === 'ACCOUNT_LOGIN' ? this.mask(credential.accountSubject) : null,
      oauthScopes: Array.isArray(credential.oauthScopes) ? credential.oauthScopes : [],
      accessTokenExpiresAt: credential.accessTokenExpiresAt ?? null,
      authErrorCode: credential.authErrorCode ?? null,
      lastValidatedAt: credential.lastValidatedAt,
      createdAt: credential.createdAt,
      updatedAt: credential.updatedAt,
    };
  }

  presentCredential(credential: any) {
    return this.present(credential);
  }

  private listWhere(user: AiCredentialUser) {
    const shared: Array<{ scope: 'SYSTEM' | 'WORKSPACE'; workspaceId: string | null }> = [
      { scope: 'SYSTEM', workspaceId: null },
    ];
    if (user.workspaceId) shared.push({ scope: 'WORKSPACE', workspaceId: user.workspaceId });
    return { OR: [{ ...this.userScope(user) }, ...shared] };
  }

  private async findAccessible(user: AiCredentialUser, id: string) {
    const item = await this.db.aiProviderCredential.findFirst({
      where: { id, ...this.listWhere(user) },
    });
    if (!item) throw new NotFoundException('AI provider credential not found');
    if (item.scope !== 'USER' && !this.canManageShared(user))
      throw new ForbiddenException('Shared credential access denied');
    return item;
  }

  list(user: AiCredentialUser) {
    return this.db.aiProviderCredential
      .findMany({
        where: this.listWhere(user),
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      })
      .then((items) => items.map((item) => this.present(item)));
  }

  async listActiveDefinitions(user: AiCredentialUser) {
    const items = await this.db.aiProviderCredential.findMany({
      where: {
        AND: [
          this.listWhere(user),
          {
            enabled: true,
            definition: {
              enabled: true,
              ...(user.workspaceId ? { workspaceId: user.workspaceId } : {}),
            },
            OR: [
              { authMethod: 'API_KEY' },
              { authMethod: 'ACCOUNT_LOGIN', authStatus: 'CONNECTED' },
            ],
          },
        ],
      },
      include: { definition: true },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return items.map((item) => ({
      id: item.id,
      priority: item.priority ?? 1,
      credential: item,
      definition: item.definition,
    }));
  }

  getDefinition(id: string, actor?: AiCredentialUser) {
    return this.findDefinition(id, actor?.workspaceId);
  }

  async reorder(user: AiCredentialUser, dto: ReorderAiProviderCredentialsDto) {
    const current = await this.db.aiProviderCredential.findMany({
      where: this.listWhere(user),
      select: { id: true },
    });
    const currentIds = current.map((item) => item.id);
    const orderedIds = [...new Set(dto.orderedCredentialIds)];
    if (
      orderedIds.length !== currentIds.length ||
      orderedIds.some((id) => !currentIds.includes(id))
    ) {
      throw new BadRequestException(
        'The credential order must include every accessible AI credential exactly once',
      );
    }
    await (this.db as any).$transaction(async (tx: any) => {
      for (const [index, id] of orderedIds.entries())
        await tx.aiProviderCredential.update({ where: { id }, data: { priority: index + 1 } });
    });
    await this.audit(user, 'AI_PROVIDER_CREDENTIALS_REORDERED', 'all', {
      orderedCredentialIds: orderedIds,
    });
    return this.list(user);
  }

  async getActiveCredentials(
    userId: string,
    provider: string,
  ): Promise<AiProviderCredentials | undefined> {
    const item = await this.db.aiProviderCredential.findFirst({
      where: { userId, workspaceId: null, scope: 'USER', provider, enabled: true },
    });
    if (!item || !this.isConnected(item)) return undefined;
    return this.toProviderCredentials(item);
  }

  async resolveForDefinition(
    definitionId: string,
    actor: AiCredentialUser,
    provider?: string,
  ): Promise<AiCredentialResolution | undefined> {
    const definition = await this.findDefinition(definitionId, actor.workspaceId);
    if (!definition) throw new NotFoundException('AI definition not found');

    const linked =
      (await this.db.aiProviderCredential.findMany({
        where: { definitionId, enabled: true },
        orderBy: [{ priority: 'asc' }, { updatedAt: 'desc' }],
      })) ?? [];
    const fallback =
      (await this.db.aiProviderCredential.findMany({
        where: { ...this.listWhere(actor), enabled: true, ...(provider ? { provider } : {}) },
        orderBy: [{ priority: 'asc' }, { updatedAt: 'desc' }],
      })) ?? [];
    const linkedIds = new Set(linked.map((item) => item.id));
    const candidates = [...linked, ...fallback.filter((item) => !linkedIds.has(item.id))];

    const selected = candidates.find((candidate) =>
      this.isUsableForActor(candidate, actor, provider),
    );
    if (!selected) return undefined;
    await this.audit(actor, 'AI_PROVIDER_CREDENTIAL_RESOLVED', selected.id, {
      definitionId,
      provider: selected.provider,
      scope: selected.scope ?? 'USER',
    });
    return {
      credentialId: selected.id,
      definitionId,
      provider: selected.provider,
      scope: (selected.scope ?? 'USER') as AiCredentialScope,
      workspaceId: selected.workspaceId ?? null,
      credentials: await this.toProviderCredentials(selected),
    };
  }

  async create(user: AiCredentialUser, dto: CreateAiProviderCredentialDto) {
    const scope = this.normalizeScope(user, dto.scope);
    const existing = await this.db.aiProviderCredential.findFirst({
      where: { ...scope, provider: dto.provider },
    });
    const authMethod = dto.authMethod ?? 'API_KEY';
    if (authMethod === 'API_KEY' && !dto.apiKey?.trim())
      throw new BadRequestException('API key is required for API key authentication');
    const priority =
      existing?.priority ??
      ((
        await this.db.aiProviderCredential.findFirst({
          where: this.listWhere(user),
          orderBy: { priority: 'desc' },
          select: { priority: true },
        })
      )?.priority ?? 0) + 1;
    const data = {
      ...scope,
      provider: dto.provider.trim(),
      encryptedApiKey: authMethod === 'API_KEY' ? encryptSecret(dto.apiKey!) : null,
      encryptedAccessToken: null,
      encryptedRefreshToken: null,
      accessTokenExpiresAt: null,
      oauthScopes: Prisma.DbNull,
      authErrorCode: null,
      authErrorAt: null,
      authMethod,
      accountEmail: authMethod === 'ACCOUNT_LOGIN' ? dto.accountEmail?.trim() || null : null,
      accountSubject: null,
      authStatus: authMethod === 'API_KEY' ? 'CONFIGURED' : 'DISCONNECTED',
      model: dto.model?.trim() || null,
      baseUrl: dto.baseUrl?.trim() || null,
      tokenLimit: dto.tokenLimit ?? 4096,
      priority,
      enabled: dto.enabled ?? true,
      lastValidatedAt: null,
    };
    const item = existing
      ? await this.db.aiProviderCredential.update({ where: { id: existing.id }, data })
      : await this.db.aiProviderCredential.create({ data: { userId: user.userId, ...data } });
    await this.audit(user, 'AI_PROVIDER_CREDENTIAL_UPSERT', item.id, {
      provider: item.provider,
      scope: item.scope,
    });
    return this.present(item);
  }

  async update(user: AiCredentialUser, id: string, dto: UpdateAiProviderCredentialDto) {
    const existing = await this.findAccessible(user, id);
    const nextScope = this.normalizeScope(
      user,
      (dto.scope ?? existing.scope ?? 'USER') as AiCredentialScope,
    );
    const provider = dto.provider?.trim() || existing.provider;
    const authMethod = (dto.authMethod ??
      existing.authMethod ??
      'API_KEY') as AiCredentialAuthMethod;
    if (
      authMethod === 'API_KEY' &&
      dto.authMethod === 'API_KEY' &&
      !dto.apiKey?.trim() &&
      !existing.encryptedApiKey
    ) {
      throw new BadRequestException('API key is required for API key authentication');
    }
    const authChanged = authMethod !== (existing.authMethod ?? 'API_KEY');
    const duplicate = await this.db.aiProviderCredential.findFirst({
      where: { ...nextScope, provider, NOT: { id } },
    });
    if (duplicate)
      throw new ConflictException('An AI credential already exists for this scope and provider');
    const item = await this.db.aiProviderCredential.update({
      where: { id },
      data: {
        ...nextScope,
        provider,
        authMethod,
        ...(authMethod === 'API_KEY'
          ? {
              ...(dto.apiKey ? { encryptedApiKey: encryptSecret(dto.apiKey) } : {}),
              ...(authChanged
                ? {
                    encryptedAccessToken: null,
                    encryptedRefreshToken: null,
                    accessTokenExpiresAt: null,
                    oauthScopes: Prisma.DbNull,
                    accountEmail: null,
                    accountSubject: null,
                    authStatus: 'CONFIGURED',
                    authErrorCode: null,
                    authErrorAt: null,
                    lastValidatedAt: null,
                  }
                : {}),
              ...(dto.apiKey ? { authStatus: 'CONFIGURED', lastValidatedAt: null } : {}),
            }
          : {
              ...(authChanged
                ? {
                    encryptedApiKey: null,
                    encryptedAccessToken: null,
                    encryptedRefreshToken: null,
                    accessTokenExpiresAt: null,
                    oauthScopes: Prisma.DbNull,
                    accountSubject: null,
                    authStatus: 'DISCONNECTED',
                    authErrorCode: null,
                    authErrorAt: null,
                    lastValidatedAt: null,
                  }
                : {}),
              ...(dto.accountEmail !== undefined
                ? { accountEmail: dto.accountEmail.trim() || null }
                : {}),
            }),
        ...(dto.model !== undefined ? { model: dto.model.trim() || null } : {}),
        ...(dto.baseUrl !== undefined ? { baseUrl: dto.baseUrl.trim() || null } : {}),
        ...(dto.tokenLimit !== undefined ? { tokenLimit: dto.tokenLimit } : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
      },
    });
    await this.audit(user, 'AI_PROVIDER_CREDENTIAL_UPDATED', id, {
      provider: item.provider,
      scope: item.scope,
    });
    return this.present(item);
  }

  async remove(user: AiCredentialUser, id: string) {
    const existing = await this.findAccessible(user, id);
    await this.db.aiProviderCredential.delete({ where: { id } });
    await this.audit(user, 'AI_PROVIDER_CREDENTIAL_DELETED', id, {
      provider: existing.provider,
      scope: existing.scope,
    });
    return { success: true };
  }

  async test(user: AiCredentialUser, id: string) {
    const item = await this.findAccessible(user, id);
    if (!this.isConnected(item))
      return { success: false, code: 'AUTHENTICATION', message: 'Tai khoan AI chua duoc ket noi.' };
    try {
      await this.validateConnection(item.provider, await this.toProviderCredentials(item));
      const updated = await this.db.aiProviderCredential.update({
        where: { id },
        data: { lastValidatedAt: new Date() },
      });
      await this.audit(user, 'AI_PROVIDER_CONNECTION_TESTED', id, {
        provider: item.provider,
        scope: item.scope,
        success: true,
      });
      return { success: true, credential: this.present(updated) };
    } catch (error) {
      const normalized = normalizeAiError(error);
      await this.audit(user, 'AI_PROVIDER_CONNECTION_TESTED', id, {
        provider: item.provider,
        scope: item.scope,
        success: false,
        code: normalized.code,
      });
      return { success: false, code: normalized.code, message: normalized.message };
    }
  }

  async startAccountLogin(user: AiCredentialUser, id: string) {
    if (this.oauth) return this.oauth.start(user, id);
    const item = await this.findAccessible(user, id);
    const provider = item.provider.toLowerCase();
    const message =
      provider === 'gemini'
        ? 'Gemini OAuth can duoc cau hinh OAuth client cua Google truoc khi dang nhap.'
        : provider === 'openai'
          ? 'OpenAI/Codex account login khong phai la API credential tuong thich cho backend nay.'
          : provider === 'claude'
            ? 'Claude API hien tai can API key; chua co account OAuth cho backend nay.'
            : 'Provider nay chua co OAuth adapter.';
    return {
      status: 'NOT_CONFIGURED',
      provider: item.provider,
      authMethod: 'ACCOUNT_LOGIN',
      message,
    };
  }

  async disconnectAccount(user: AiCredentialUser, id: string) {
    if (this.oauth) return this.oauth.disconnect(user, id).then((item) => this.present(item));
    await this.findAccessible(user, id);
    const item = await this.db.aiProviderCredential.update({
      where: { id },
      data: {
        encryptedAccessToken: null,
        encryptedRefreshToken: null,
        accessTokenExpiresAt: null,
        oauthScopes: Prisma.DbNull,
        accountEmail: null,
        accountSubject: null,
        authStatus: 'DISCONNECTED',
        lastValidatedAt: null,
      },
    });
    await this.audit(user, 'AI_PROVIDER_ACCOUNT_DISCONNECTED', id, { provider: item.provider });
    return this.present(item);
  }

  async attachToDefinition(user: AiCredentialUser, definitionId: string, credentialId: string) {
    const definition = await this.findDefinition(definitionId, user.workspaceId);
    if (!definition) throw new NotFoundException('AI definition not found');
    const credential = await this.findAccessible(user, credentialId);
    if (credential.scope === 'USER' && credential.userId !== user.userId)
      throw new ForbiddenException('User credential access denied');
    if (credential.scope === 'WORKSPACE' && credential.workspaceId !== user.workspaceId)
      throw new ForbiddenException('Workspace credential access denied');
    const item = await this.db.aiProviderCredential.update({
      where: { id: credentialId },
      data: { definitionId },
    });
    await this.audit(user, 'AI_PROVIDER_CREDENTIAL_ATTACHED', credentialId, {
      definitionId,
      scope: item.scope,
    });
    return this.present(item);
  }

  async detachFromDefinition(user: AiCredentialUser, definitionId: string, credentialId?: string) {
    const definition = await this.findDefinition(definitionId, user.workspaceId, { id: true });
    if (!definition) throw new NotFoundException('AI definition not found');
    const credentials = await this.db.aiProviderCredential.findMany({
      where: { definitionId, ...(credentialId ? { id: credentialId } : {}) },
    });
    if (credentials.length === 0) return { success: true };
    for (const credential of credentials) {
      await this.findAccessible(user, credential.id);
      await this.db.aiProviderCredential.update({
        where: { id: credential.id },
        data: { definitionId: null },
      });
      await this.audit(user, 'AI_PROVIDER_CREDENTIAL_DETACHED', credential.id, { definitionId });
    }
    return this.present({ ...credentials[0], definitionId: null });
  }

  private isUsableForActor(credential: any, actor: AiCredentialUser, provider?: string) {
    if (!credential.enabled || (provider && credential.provider !== provider)) return false;
    const scope = credential.scope ?? 'USER';
    if (scope === 'USER' && credential.userId !== actor.userId) return false;
    if (
      scope === 'WORKSPACE' &&
      (!actor.workspaceId || credential.workspaceId !== actor.workspaceId)
    )
      return false;
    if (!this.isConnected(credential)) return false;
    if (scope !== 'USER' && !credential.lastValidatedAt) return false;
    return true;
  }

  private findDefinition(
    id: string,
    workspaceId?: string | null,
    select?: Record<string, boolean>,
  ) {
    const where = { id, ...(workspaceId ? { workspaceId } : {}) };
    const delegate = this.db.aiDefinition as any;
    return typeof delegate.findFirst === 'function'
      ? delegate.findFirst({ where, ...(select ? { select } : {}) })
      : delegate.findUnique({ where, ...(select ? { select } : {}) });
  }

  private async toProviderCredentials(item: any): Promise<AiProviderCredentials> {
    if (this.oauth) return this.oauth.toProviderCredentials(item);
    const apiKey = decryptSecret(item.encryptedApiKey) ?? '';
    if (item.authMethod === 'ACCOUNT_LOGIN') {
      const accessToken = decryptSecret(item.encryptedAccessToken) ?? '';
      if (!accessToken) throw new BadRequestException('AI account login is not connected');
      return {
        apiKey: accessToken,
        authType: 'OAUTH_ACCESS_TOKEN',
        model: item.model ?? undefined,
        baseUrl: item.baseUrl ?? undefined,
      };
    }
    if (!apiKey) throw new BadRequestException('AI credential is not connected');
    return {
      apiKey,
      authType: 'API_KEY',
      model: item.model ?? undefined,
      baseUrl: item.baseUrl ?? undefined,
    };
  }

  private isConnected(item: any) {
    const authMethod = item.authMethod ?? 'API_KEY';
    return authMethod === 'API_KEY'
      ? Boolean(decryptSecret(item.encryptedApiKey))
      : item.authStatus === 'CONNECTED' &&
          Boolean(
            decryptSecret(item.encryptedAccessToken) || decryptSecret(item.encryptedRefreshToken),
          );
  }

  private async validateConnection(providerId: string, credentials: AiProviderCredentials) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.providers.get(providerId).validateConnection(credentials),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('connection timeout')),
            CONNECTION_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private audit(
    user: AiCredentialUser,
    action: string,
    targetId: string,
    details: Record<string, unknown>,
  ) {
    return this.db.activityLog.create({
      data: {
        ...getAuditContext(user),
        action,
        target: 'ai_provider_credential',
        targetId,
        details: details as any,
      },
    });
  }
}
