ALTER TABLE "cashbook_categories" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "bank_transfer_accounts" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "payment_webhook_secrets" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "print_templates" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "module_configs" ADD COLUMN "workspaceId" TEXT;

UPDATE "cashbook_categories" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "bank_transfer_accounts" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "payment_webhook_secrets" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "print_templates" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "module_configs" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;

ALTER TABLE "cashbook_categories" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "bank_transfer_accounts" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "payment_webhook_secrets" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "print_templates" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "module_configs" ALTER COLUMN "workspaceId" SET NOT NULL;

DROP INDEX IF EXISTS "cashbook_categories_type_name_key";
DROP INDEX IF EXISTS "bank_transfer_accounts_accountNumber_key";
DROP INDEX IF EXISTS "payment_webhook_secrets_provider_name_key";
DROP INDEX IF EXISTS "print_templates_type_key";
DROP INDEX IF EXISTS "module_configs_key_key";

CREATE UNIQUE INDEX "cashbook_categories_workspaceId_type_name_key"
  ON "cashbook_categories"("workspaceId", "type", "name");
CREATE UNIQUE INDEX "bank_transfer_accounts_workspaceId_accountNumber_key"
  ON "bank_transfer_accounts"("workspaceId", "accountNumber");
CREATE UNIQUE INDEX "payment_webhook_secrets_workspaceId_provider_name_key"
  ON "payment_webhook_secrets"("workspaceId", "provider", "name");
CREATE UNIQUE INDEX "print_templates_workspaceId_type_key"
  ON "print_templates"("workspaceId", "type");
CREATE UNIQUE INDEX "module_configs_workspaceId_key_key"
  ON "module_configs"("workspaceId", "key");

CREATE INDEX "cashbook_categories_workspaceId_type_isActive_sortOrder_idx"
  ON "cashbook_categories"("workspaceId", "type", "isActive", "sortOrder");
CREATE INDEX "bank_transfer_accounts_workspaceId_isDefault_isActive_idx"
  ON "bank_transfer_accounts"("workspaceId", "isDefault", "isActive");
CREATE INDEX "payment_webhook_secrets_workspaceId_provider_createdAt_idx"
  ON "payment_webhook_secrets"("workspaceId", "provider", "createdAt");
CREATE INDEX "module_configs_workspaceId_isActive_idx"
  ON "module_configs"("workspaceId", "isActive");

ALTER TABLE "cashbook_categories"
  ADD CONSTRAINT "cashbook_categories_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bank_transfer_accounts"
  ADD CONSTRAINT "bank_transfer_accounts_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_webhook_secrets"
  ADD CONSTRAINT "payment_webhook_secrets_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "print_templates"
  ADD CONSTRAINT "print_templates_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "module_configs"
  ADD CONSTRAINT "module_configs_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
