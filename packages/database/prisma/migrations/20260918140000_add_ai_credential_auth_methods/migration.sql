-- Support API keys and explicit account-login state without storing provider sessions in plaintext.
ALTER TABLE "ai_provider_credentials"
  ALTER COLUMN "encryptedApiKey" DROP NOT NULL;

ALTER TABLE "ai_provider_credentials"
  ADD COLUMN "authMethod" TEXT NOT NULL DEFAULT 'API_KEY',
  ADD COLUMN "accountEmail" TEXT,
  ADD COLUMN "accountSubject" TEXT,
  ADD COLUMN "authStatus" TEXT NOT NULL DEFAULT 'CONFIGURED';
