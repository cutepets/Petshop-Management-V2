ALTER TABLE "ai_provider_credentials"
  ADD COLUMN "encryptedAccessToken" TEXT,
  ADD COLUMN "encryptedRefreshToken" TEXT,
  ADD COLUMN "accessTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN "oauthScopes" JSONB,
  ADD COLUMN "authErrorCode" TEXT,
  ADD COLUMN "authErrorAt" TIMESTAMP(3);

CREATE TABLE "ai_oauth_sessions" (
  "id" TEXT NOT NULL,
  "credentialId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "workspaceId" TEXT,
  "provider" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL,
  "codeVerifierEnc" TEXT NOT NULL,
  "nonceHash" TEXT,
  "redirectUri" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_oauth_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_oauth_sessions_stateHash_key"
  ON "ai_oauth_sessions"("stateHash");
CREATE INDEX "ai_oauth_sessions_credentialId_expiresAt_idx"
  ON "ai_oauth_sessions"("credentialId", "expiresAt");
CREATE INDEX "ai_oauth_sessions_userId_createdAt_idx"
  ON "ai_oauth_sessions"("userId", "createdAt");

ALTER TABLE "ai_oauth_sessions"
  ADD CONSTRAINT "ai_oauth_sessions_credentialId_fkey"
  FOREIGN KEY ("credentialId") REFERENCES "ai_provider_credentials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_oauth_sessions"
  ADD CONSTRAINT "ai_oauth_sessions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
