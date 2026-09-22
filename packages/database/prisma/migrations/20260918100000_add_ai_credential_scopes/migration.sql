ALTER TABLE "ai_provider_credentials"
  ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'USER',
  ADD COLUMN "definitionId" TEXT;

ALTER TABLE "ai_provider_credentials"
  ADD CONSTRAINT "ai_provider_credentials_scope_check"
  CHECK ("scope" IN ('USER', 'SYSTEM', 'WORKSPACE'));

CREATE UNIQUE INDEX "ai_provider_credentials_definitionId_key"
  ON "ai_provider_credentials"("definitionId");

CREATE INDEX "ai_provider_credentials_scope_workspace_provider_enabled_idx"
  ON "ai_provider_credentials"("scope", "workspaceId", "provider", "enabled");

CREATE UNIQUE INDEX "ai_provider_credentials_shared_scope_provider_key"
  ON "ai_provider_credentials"("scope", "workspaceId", "provider")
  WHERE "scope" IN ('SYSTEM', 'WORKSPACE');

ALTER TABLE "ai_provider_credentials"
  ADD CONSTRAINT "ai_provider_credentials_definitionId_fkey"
  FOREIGN KEY ("definitionId") REFERENCES "ai_definitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
