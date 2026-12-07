import { google } from 'googleapis';
import { createHash } from 'crypto';
import { AiOAuthProviderError } from '../ai-account-auth.types.js';
import type {
  AiAccountAuthAdapter,
  AiOAuthRefreshResult,
  AiOAuthTokenSet,
} from '../ai-account-auth.types.js';

const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const DEFAULT_API_BASE_URL = 'http://localhost:3001';
const DEFAULT_WEB_BASE_URL = 'http://localhost:3000';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/cloud-platform',
];

type GoogleTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
};

export class GeminiOAuthAdapter implements AiAccountAuthAdapter {
  readonly provider = 'gemini';
  private storedClient?: { clientId?: string; clientSecret?: string };

  configure(client?: { clientId?: string; clientSecret?: string }) {
    this.storedClient = client;
  }

  private get clientId() {
    return (
      this.storedClient?.clientId?.trim() ||
      process.env['AI_GEMINI_OAUTH_CLIENT_ID']?.trim() ||
      process.env['GOOGLE_AUTH_CLIENT_ID']?.trim() ||
      ''
    );
  }

  private get clientSecret() {
    return (
      this.storedClient?.clientSecret?.trim() ||
      process.env['AI_GEMINI_OAUTH_CLIENT_SECRET']?.trim() ||
      process.env['GOOGLE_AUTH_CLIENT_SECRET']?.trim() ||
      ''
    );
  }

  get redirectUri() {
    return (
      process.env['AI_GEMINI_OAUTH_REDIRECT_URI']?.trim() ||
      `${this.getApiBaseUrl()}/api/ai/oauth/gemini/callback`
    );
  }

  isConfigured() {
    return Boolean(this.clientId && this.clientSecret && this.redirectUri);
  }

  buildAuthorizationUrl(input: {
    state: string;
    codeChallenge: string;
    nonce: string;
    redirectUri: string;
    accountEmail?: string;
  }) {
    const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
    url.searchParams.set('client_id', this.clientId);
    url.searchParams.set('redirect_uri', input.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
    url.searchParams.set('state', input.state);
    url.searchParams.set('code_challenge', input.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('nonce', input.nonce);
    if (input.accountEmail?.trim()) url.searchParams.set('login_hint', input.accountEmail.trim());
    return url.toString();
  }

  async exchangeCode(input: {
    code: string;
    codeVerifier: string;
    nonceHash: string;
    redirectUri: string;
  }): Promise<AiOAuthTokenSet> {
    const token = await this.requestToken({
      code: input.code,
      code_verifier: input.codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: input.redirectUri,
    });
    const accessToken = this.required(token.access_token, 'OAUTH_ACCESS_TOKEN_MISSING');
    const idToken = this.required(token.id_token, 'OAUTH_ID_TOKEN_MISSING');
    const client = new google.auth.OAuth2(this.clientId, this.clientSecret, input.redirectUri);
    const ticket = await client.verifyIdToken({ idToken, audience: this.clientId });
    const payload = ticket.getPayload();
    if (!payload?.nonce || this.hash(payload.nonce) !== input.nonceHash)
      throw new AiOAuthProviderError('OAUTH_NONCE_INVALID', 'Gemini OAuth nonce is invalid');
    const subject = String(payload?.sub ?? '').trim();
    if (!subject)
      throw new AiOAuthProviderError(
        'OAUTH_SUBJECT_MISSING',
        'Gemini OAuth account subject is missing',
      );
    return {
      accessToken,
      refreshToken: token.refresh_token,
      expiresAt: this.expiresAt(token.expires_in),
      subject,
      email:
        String(payload?.email ?? '')
          .trim()
          .toLowerCase() || undefined,
      scopes: this.scopes(token.scope),
    };
  }

  async refresh(input: { refreshToken: string }): Promise<AiOAuthRefreshResult> {
    const token = await this.requestToken({
      grant_type: 'refresh_token',
      refresh_token: input.refreshToken,
    });
    return {
      accessToken: this.required(token.access_token, 'OAUTH_ACCESS_TOKEN_MISSING'),
      refreshToken: token.refresh_token,
      expiresAt: this.expiresAt(token.expires_in),
    };
  }

  async revoke(input: { refreshToken?: string; accessToken?: string }) {
    const token = input.refreshToken || input.accessToken;
    if (!token) return;
    const response = await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, {
      method: 'POST',
    });
    if (!response.ok && response.status !== 400)
      throw new AiOAuthProviderError('OAUTH_REVOKE_FAILED', 'Gemini OAuth token revoke failed');
  }

  private async requestToken(parameters: Record<string, string>) {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      ...parameters,
    });
    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
    });
    const payload = await this.readJson<GoogleTokenResponse & { error?: string }>(response);
    if (!response.ok)
      throw new AiOAuthProviderError(
        payload.error || 'OAUTH_TOKEN_EXCHANGE_FAILED',
        'Gemini OAuth token exchange failed',
      );
    return payload;
  }

  private async readJson<T>(response: Response): Promise<T> {
    try {
      return (await response.json()) as T;
    } catch {
      throw new AiOAuthProviderError(
        'OAUTH_INVALID_RESPONSE',
        'Gemini OAuth returned an invalid response',
      );
    }
  }

  private required(value: string | undefined, code: string) {
    if (!value?.trim())
      throw new AiOAuthProviderError(code, 'Gemini OAuth response is missing a required token');
    return value;
  }

  private expiresAt(expiresIn?: number) {
    return typeof expiresIn === 'number' && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000)
      : undefined;
  }

  private scopes(value?: string) {
    return (value || GOOGLE_SCOPES.join(' '))
      .split(/\s+/)
      .map((scope) => scope.trim())
      .filter(Boolean);
  }

  private hash(value: string) {
    return createHash('sha256').update(value).digest('base64url');
  }

  private getApiBaseUrl() {
    return (
      process.env['PUBLIC_API_URL'] ||
      process.env['API_PUBLIC_URL'] ||
      process.env['NEXT_PUBLIC_API_URL'] ||
      DEFAULT_API_BASE_URL
    ).replace(/\/+$/, '');
  }

  static getWebBaseUrl() {
    const configured =
      process.env['PUBLIC_WEB_URL'] ||
      process.env['WEB_APP_URL'] ||
      process.env['NEXT_PUBLIC_APP_URL'];
    if (configured) return configured.replace(/\/+$/, '');
    return (
      (process.env['CORS_ORIGINS'] || DEFAULT_WEB_BASE_URL).split(',')[0] || DEFAULT_WEB_BASE_URL
    )
      .trim()
      .replace(/\/+$/, '');
  }
}
