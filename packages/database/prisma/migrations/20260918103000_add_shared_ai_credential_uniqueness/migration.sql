CREATE UNIQUE INDEX IF NOT EXISTS "ai_provider_credentials_shared_scope_provider_key"
  ON "ai_provider_credentials"("scope", "workspaceId", "provider")
  WHERE "scope" IN ('SYSTEM', 'WORKSPACE');
