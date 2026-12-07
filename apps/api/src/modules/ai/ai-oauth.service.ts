import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@petshop/database';
import { createHash, randomBytes } from 'crypto';
import { DatabaseService } from '../../database/database.service.js';
import { decryptSecret, encryptSecret } from '../../common/utils/secret-box.util.js';
import { AiProviderService } from './ai-provider.service.js';
import { hasAnyActorPermission } from '../../common/security/permission-policy.util.js';
import { GeminiOAuthAdapter } from './providers/gemini-oauth.adapter.js';
import { AiOAuthProviderError } from './ai-account-auth.types.js';
import type { AiAccountAuthAdapter, AiOAuthRefreshResult } from './ai-account-auth.types.js';
import type { AiCredentialUser } from './ai-credentials.types.js';
import type { AiProviderCredentials } from '@petshop/shared';
import { getAuditContext } from '../../common/security/audit-context.js';

const OAUTH_SESSION_TTL_MS = 10 * 60_000;
const ACCESS_TOKEN_REFRESH_SKEW_MS = 60_000;

const PROVIDER_CAPABILITY_MESSAGES: Record<string, string> = {
  openai: 'OpenAI API dung API key/Bearer; chua co user OAuth cong khai cho ChatGPT/Codex.',
  claude:
    'Claude API dung API key hoac Workload Identity Federation; WIF khong phai dang nhap Claude.ai.',
  mock: 'Mock provider khong can dang nhap tai khoan.',
};

@Injectable()
export class AiOAuthService {
  private readonly adapters = new Map<string, AiAccountAuthAdapter>();

  constructor(
    private readonly db: DatabaseService,
    private readonly providers: AiProviderService,
    geminiOAuth: GeminiOAuthAdapter,
  ) {
    this.adapters.set(geminiOAuth.provider, geminiOAuth);
  }

  async listCapabilities() {
    await this.configureStoredOAuthClients();
    const providers = ['openai', 'gemini', 'claude', 'mock'];
    return providers.map((provider) => {
      const adapter = this.adapters.get(provider);
      return {
        provider,
        accountLoginSupported: Boolean(adapter),
        configured: Boolean(adapter?.isConfigured()),
        message: adapter?.isConfigured()
          ? 'OAuth san sang'
          : adapter
            ? 'OAuth chua cau hinh client ID, secret va callback URI.'
            : (PROVIDER_CAPABILITY_MESSAGES[provider] ?? 'Provider chua co account OAuth adapter.'),
      };
    });
  }

  async start(user: AiCredentialUser, id: string) {
    await this.configureStoredOAuthClients();
    const credential = await this.findAccessible(user, id);
    if ((credential.authMethod ?? 'API_KEY') !== 'ACCOUNT_LOGIN') {
      throw new BadRequestException('Credential phai dung phuong thuc dang nhap tai khoan');
    }

    const adapter = this.adapters.get(credential.provider.toLowerCase());
    if (!adapter || !adapter.isConfigured()) {
      return {
        status: 'NOT_CONFIGURED',
        provider: credential.provider,
        authMethod: 'ACCOUNT_LOGIN' as const,
        message: adapter
          ? 'OAuth provider chua duoc cau hinh client ID, secret va callback URI.'
          : 'Provider nay chua co OAuth adapter.',
      };
    }

    const state = this.randomToken();
    const codeVerifier = this.randomToken();
    const nonce = this.randomToken();
    const expiresAt = new Date(Date.now() + OAUTH_SESSION_TTL_MS);
    const redirectUri = this.redirectUri(adapter);
    await this.db.aiOAuthSession.updateMany({
      where: { credentialId: credential.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    await this.db.aiOAuthSession.create({
      data: {
        credentialId: credential.id,
        userId: user.userId,
        workspaceId: credential.workspaceId ?? null,
        provider: credential.provider.toLowerCase(),
        stateHash: this.hash(state),
        codeVerifierEnc: encryptSecret(codeVerifier),
        nonceHash: this.hash(nonce),
        redirectUri,
        expiresAt,
      },
    });
    await this.db.aiProviderCredential.update({
      where: { id: credential.id },
      data: { authStatus: 'AUTHORIZING', authErrorCode: null, authErrorAt: null },
    });
    await this.audit(user, 'AI_PROVIDER_ACCOUNT_LOGIN_STARTED', credential.id, {
      provider: credential.provider,
      scope: credential.scope,
    });
    return {
      status: 'AUTHORIZATION_REQUIRED',
      provider: credential.provider,
      authMethod: 'ACCOUNT_LOGIN' as const,
      authorizationUrl: adapter.buildAuthorizationUrl({
        state,
        codeChallenge: this.codeChallenge(codeVerifier),
        nonce,
        redirectUri,
        accountEmail: credential.accountEmail ?? undefined,
      }),
      expiresAt,
    };
  }

  async status(user: AiCredentialUser, id: string) {
    const credential = await this.findAccessible(user, id);
    return {
      provider: credential.provider,
      authMethod: credential.authMethod ?? 'API_KEY',
      authStatus: credential.authStatus ?? 'DISCONNECTED',
      accountEmail: credential.accountEmail ?? null,
      accountSubjectMasked: this.mask(credential.accountSubject),
      scopes: Array.isArray(credential.oauthScopes) ? credential.oauthScopes : [],
      accessTokenExpiresAt: credential.accessTokenExpiresAt ?? null,
      lastValidatedAt: credential.lastValidatedAt ?? null,
      lastErrorCode: credential.authErrorCode ?? null,
    };
  }

  async handleCallback(provider: string, input: { code?: string; state?: string; error?: string }) {
    await this.configureStoredOAuthClients();
    const safeProvider = provider.trim().toLowerCase();
    if (input.error)
      return { redirectUrl: this.redirectUrl('error', safeProvider, 'OAUTH_PROVIDER_DENIED') };
    if (!input.code || !input.state)
      return { redirectUrl: this.redirectUrl('error', safeProvider, 'OAUTH_CALLBACK_INVALID') };

    const session = await this.db.aiOAuthSession.findUnique({
      where: { stateHash: this.hash(input.state) },
      include: { credential: true },
    });
    if (
      !session ||
      session.provider !== safeProvider ||
      session.consumedAt ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return { redirectUrl: this.redirectUrl('error', safeProvider, 'OAUTH_STATE_INVALID') };
    }

    const consumed = await this.db.aiOAuthSession.updateMany({
      where: { id: session.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      return { redirectUrl: this.redirectUrl('error', safeProvider, 'OAUTH_STATE_CONSUMED') };
    try {
      const adapter = this.adapters.get(safeProvider);
      if (!adapter || !adapter.isConfigured())
        throw new AiOAuthProviderError('OAUTH_NOT_CONFIGURED', 'OAuth provider is not configured');
      if ((session.credential.authMethod ?? 'API_KEY') !== 'ACCOUNT_LOGIN')
        throw new AiOAuthProviderError(
          'OAUTH_CREDENTIAL_CHANGED',
          'Credential authentication method changed',
        );
      const codeVerifier = decryptSecret(session.codeVerifierEnc);
      const nonceHash = session.nonceHash ?? '';
      if (!codeVerifier || !nonceHash)
        throw new AiOAuthProviderError('OAUTH_SESSION_INVALID', 'OAuth session is invalid');
      const tokenSet = await adapter.exchangeCode({
        code: input.code,
        codeVerifier,
        nonceHash,
        redirectUri: session.redirectUri,
      });
      await this.validateProviderToken(session.credential, tokenSet.accessToken);
      await this.db.aiProviderCredential.update({
        where: { id: session.credentialId },
        data: {
          encryptedApiKey: null,
          encryptedAccessToken: encryptSecret(tokenSet.accessToken),
          encryptedRefreshToken: tokenSet.refreshToken
            ? encryptSecret(tokenSet.refreshToken)
            : null,
          accessTokenExpiresAt: tokenSet.expiresAt ?? null,
          oauthScopes: tokenSet.scopes,
          accountSubject: tokenSet.subject ?? null,
          accountEmail: tokenSet.email ?? session.credential.accountEmail ?? null,
          authStatus: 'CONNECTED',
          authErrorCode: null,
          authErrorAt: null,
          lastValidatedAt: new Date(),
        },
      });
      await this.audit(
        { userId: session.userId },
        'AI_PROVIDER_ACCOUNT_CONNECTED',
        session.credentialId,
        { provider: safeProvider, scope: session.credential.scope },
      );
      return { redirectUrl: this.redirectUrl('success', safeProvider) };
    } catch (error) {
      const code = this.errorCode(error);
      await this.db.aiProviderCredential.update({
        where: { id: session.credentialId },
        data: {
          authStatus: 'ERROR',
          authErrorCode: code,
          authErrorAt: new Date(),
          lastValidatedAt: null,
        },
      });
      await this.audit(
        { userId: session.userId },
        'AI_PROVIDER_ACCOUNT_LOGIN_FAILED',
        session.credentialId,
        { provider: safeProvider, code },
      );
      return { redirectUrl: this.redirectUrl('error', safeProvider, code) };
    }
  }

  async disconnect(user: AiCredentialUser, id: string) {
    const credential = await this.findAccessible(user, id);
    if ((credential.authMethod ?? 'API_KEY') !== 'ACCOUNT_LOGIN')
      throw new BadRequestException('Credential is not using account login');
    const adapter = this.adapters.get(credential.provider.toLowerCase());
    const refreshToken = decryptSecret(credential.encryptedRefreshToken);
    const accessToken = decryptSecret(credential.encryptedAccessToken);
    let revokeFailed = false;
    if (adapter?.revoke && (refreshToken || accessToken)) {
      try {
        await adapter.revoke({
          refreshToken: refreshToken ?? undefined,
          accessToken: accessToken ?? undefined,
        });
      } catch {
        revokeFailed = true;
      }
    }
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
        authErrorCode: revokeFailed ? 'OAUTH_REVOKE_FAILED' : null,
        authErrorAt: revokeFailed ? new Date() : null,
        lastValidatedAt: null,
      },
    });
    await this.db.aiOAuthSession.updateMany({
      where: { credentialId: id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.audit(user, 'AI_PROVIDER_ACCOUNT_DISCONNECTED', id, {
      provider: item.provider,
      revokeFailed,
    });
    return item;
  }

  async toProviderCredentials(item: any): Promise<AiProviderCredentials> {
    await this.configureStoredOAuthClients();
    const authMethod = item.authMethod ?? 'API_KEY';
    if (authMethod === 'API_KEY') {
      const apiKey = decryptSecret(item.encryptedApiKey);
      if (!apiKey) throw new BadRequestException('AI credential is not connected');
      return {
        apiKey,
        authType: 'API_KEY',
        model: item.model ?? undefined,
        baseUrl: item.baseUrl ?? undefined,
      };
    }

    const accessToken = decryptSecret(item.encryptedAccessToken);
    const expiresAt = item.accessTokenExpiresAt ? new Date(item.accessTokenExpiresAt).getTime() : 0;
    if (accessToken && expiresAt > Date.now() + ACCESS_TOKEN_REFRESH_SKEW_MS) {
      return {
        apiKey: accessToken,
        authType: 'OAUTH_ACCESS_TOKEN',
        model: item.model ?? undefined,
        baseUrl: item.baseUrl ?? undefined,
      };
    }
    const refreshToken = decryptSecret(item.encryptedRefreshToken);
    if (!refreshToken) throw new BadRequestException('AI account login is not connected');
    const adapter = this.adapters.get(String(item.provider).toLowerCase());
    if (!adapter) throw new BadRequestException('AI provider OAuth adapter is not configured');
    let refreshed: AiOAuthRefreshResult;
    try {
      refreshed = await adapter.refresh({ refreshToken });
    } catch (error) {
      await this.db.aiProviderCredential.update({
        where: { id: item.id },
        data: {
          authStatus: 'ERROR',
          authErrorCode: this.errorCode(error),
          authErrorAt: new Date(),
        },
      });
      throw error;
    }
    await this.db.aiProviderCredential.update({
      where: { id: item.id },
      data: {
        encryptedAccessToken: encryptSecret(refreshed.accessToken),
        ...(refreshed.refreshToken
          ? { encryptedRefreshToken: encryptSecret(refreshed.refreshToken) }
          : {}),
        accessTokenExpiresAt: refreshed.expiresAt ?? null,
        authStatus: 'CONNECTED',
        authErrorCode: null,
        authErrorAt: null,
      },
    });
    return {
      apiKey: refreshed.accessToken,
      authType: 'OAUTH_ACCESS_TOKEN',
      model: item.model ?? undefined,
      baseUrl: item.baseUrl ?? undefined,
    };
  }

  private async validateProviderToken(credential: any, accessToken: string) {
    await this.providers.get(credential.provider).validateConnection({
      apiKey: accessToken,
      authType: 'OAUTH_ACCESS_TOKEN',
      model: credential.model ?? undefined,
      baseUrl: credential.baseUrl ?? undefined,
    });
  }

  private async configureStoredOAuthClients() {
    const systemConfig = (this.db as any).systemConfig;
    if (!systemConfig?.findFirst) return;
    const config = await systemConfig.findFirst({
      select: { googleAuthClientId: true, googleAuthClientSecretEnc: true },
    });
    const gemini = this.adapters.get('gemini') as
      | (AiAccountAuthAdapter & {
          configure?: (client?: { clientId?: string; clientSecret?: string }) => void;
        })
      | undefined;
    if (!gemini?.configure) return;
    gemini.configure({
      clientId: String(config?.googleAuthClientId ?? ''),
      clientSecret: decryptSecret(config?.googleAuthClientSecretEnc) ?? '',
    });
  }

  private async findAccessible(user: AiCredentialUser, id: string) {
    const item = await this.db.aiProviderCredential.findFirst({
      where: { id, OR: this.accessibleScopes(user) },
    });
    if (!item) throw new NotFoundException('AI provider credential not found');
    if (item.scope !== 'USER' && !this.canManageShared(user))
      throw new ForbiddenException('Shared credential access denied');
    return item;
  }

  private accessibleScopes(user: AiCredentialUser) {
    const shared: Array<Record<string, string | null>> = [{ scope: 'SYSTEM', workspaceId: null }];
    if (user.workspaceId) shared.push({ scope: 'WORKSPACE', workspaceId: user.workspaceId });
    return [{ userId: user.userId, workspaceId: null, scope: 'USER' }, ...shared];
  }

  private canManageShared(user: AiCredentialUser) {
    return hasAnyActorPermission(user, ['ai.manage_credentials']);
  }

  private redirectUri(adapter: AiAccountAuthAdapter) {
    return adapter.provider === 'gemini'
      ? (adapter as GeminiOAuthAdapter).redirectUri
      : `${this.apiBaseUrl()}/api/ai/oauth/${adapter.provider}/callback`;
  }

  private redirectUrl(status: 'success' | 'error', provider: string, code?: string) {
    const url = new URL('/settings/ai', GeminiOAuthAdapter.getWebBaseUrl());
    url.searchParams.set('oauth', status);
    url.searchParams.set('provider', provider);
    if (code) url.searchParams.set('code', code);
    return url.toString();
  }

  private apiBaseUrl() {
    return (
      process.env['PUBLIC_API_URL'] ||
      process.env['API_PUBLIC_URL'] ||
      `http://localhost:${process.env['API_PORT'] ?? '3001'}`
    ).replace(/\/+$/, '');
  }

  private randomToken() {
    return randomBytes(32).toString('base64url');
  }
  private hash(value: string) {
    return createHash('sha256').update(value).digest('base64url');
  }
  private codeChallenge(verifier: string) {
    return this.hash(verifier);
  }

  private mask(value: string | null | undefined) {
    if (!value) return null;
    return value.length <= 8 ? '********' : `${value.slice(0, 4)}...${value.slice(-4)}`;
  }

  private errorCode(error: unknown) {
    if (error instanceof AiOAuthProviderError) return error.code;
    if (error instanceof BadRequestException) return 'OAUTH_VALIDATION_FAILED';
    return 'OAUTH_CALLBACK_FAILED';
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
