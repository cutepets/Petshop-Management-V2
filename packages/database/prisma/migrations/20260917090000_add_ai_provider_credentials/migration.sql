CREATE TABLE "ai_provider_credentials" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "provider" TEXT NOT NULL,
    "encryptedApiKey" TEXT NOT NULL,
    "model" TEXT,
    "baseUrl" TEXT,
    "tokenLimit" INTEGER NOT NULL DEFAULT 4096,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastValidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_provider_credentials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_provider_credentials_userId_workspaceId_provider_key"
  ON "ai_provider_credentials"("userId", "workspaceId", "provider");
CREATE INDEX "ai_provider_credentials_userId_enabled_idx"
  ON "ai_provider_credentials"("userId", "enabled");
ALTER TABLE "ai_provider_credentials"
  ADD CONSTRAINT "ai_provider_credentials_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
