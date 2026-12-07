export type AiOAuthTokenSet = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  subject?: string;
  email?: string;
  scopes: string[];
};

export type AiOAuthRefreshResult = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
};

export type AiAccountAuthAdapter = {
  readonly provider: string;
  isConfigured(): boolean;
  buildAuthorizationUrl(input: {
    state: string;
    codeChallenge: string;
    nonce: string;
    redirectUri: string;
    accountEmail?: string;
  }): string;
  exchangeCode(input: {
    code: string;
    codeVerifier: string;
    nonceHash: string;
    redirectUri: string;
  }): Promise<AiOAuthTokenSet>;
  refresh(input: { refreshToken: string }): Promise<AiOAuthRefreshResult>;
  revoke?(input: { refreshToken?: string; accessToken?: string }): Promise<void>;
};

export class AiOAuthProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AiOAuthProviderError';
  }
}
