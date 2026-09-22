-- Contract phase for records that are always addressed from a workspace request.
-- The previous expand migrations already backfilled demo data; keep this migration
-- explicit so staging can fail loudly if a future backfill is incomplete.

UPDATE "customer_groups" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "products" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "services" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "promotions" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "suppliers" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "payment_methods" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "ai_definitions" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "ai_conversations" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "ai_runs" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "ai_tool_traces" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "ai_mutation_executions" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "system_configs" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "stored_assets" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "categories" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "brands" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "units" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "price_books" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;

ALTER TABLE "customer_groups" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "services" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "promotions" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "suppliers" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "payment_methods" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "ai_definitions" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "ai_conversations" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "ai_runs" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "ai_tool_traces" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "ai_mutation_executions" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "system_configs" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "stored_assets" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "categories" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "brands" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "units" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "price_books" ALTER COLUMN "workspaceId" SET NOT NULL;

DROP INDEX IF EXISTS "customer_groups_name_key";
DROP INDEX IF EXISTS "products_sku_key";
DROP INDEX IF EXISTS "products_groupCode_key";
DROP INDEX IF EXISTS "products_barcode_key";
DROP INDEX IF EXISTS "services_code_key";
DROP INDEX IF EXISTS "promotions_code_key";
DROP INDEX IF EXISTS "payment_methods_code_key";
DROP INDEX IF EXISTS "brands_name_key";
DROP INDEX IF EXISTS "units_name_key";
DROP INDEX IF EXISTS "ai_definitions_key_key";

CREATE UNIQUE INDEX "customer_groups_workspaceId_name_key" ON "customer_groups"("workspaceId", "name");
CREATE UNIQUE INDEX "products_workspaceId_sku_key" ON "products"("workspaceId", "sku");
CREATE UNIQUE INDEX "products_workspaceId_groupCode_key" ON "products"("workspaceId", "groupCode");
CREATE UNIQUE INDEX "products_workspaceId_barcode_key" ON "products"("workspaceId", "barcode");
CREATE UNIQUE INDEX "services_workspaceId_code_key" ON "services"("workspaceId", "code");
CREATE UNIQUE INDEX "promotions_workspaceId_code_key" ON "promotions"("workspaceId", "code");
CREATE UNIQUE INDEX "suppliers_workspaceId_code_key" ON "suppliers"("workspaceId", "code");
CREATE UNIQUE INDEX "brands_workspaceId_name_key" ON "brands"("workspaceId", "name");
CREATE UNIQUE INDEX "units_workspaceId_name_key" ON "units"("workspaceId", "name");
CREATE UNIQUE INDEX "ai_definitions_workspaceId_key_key" ON "ai_definitions"("workspaceId", "key");
CREATE UNIQUE INDEX "system_configs_workspaceId_key" ON "system_configs"("workspaceId");

ALTER TABLE "customer_groups" ADD CONSTRAINT "customer_groups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "products" ADD CONSTRAINT "products_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "services" ADD CONSTRAINT "services_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_definitions" ADD CONSTRAINT "ai_definitions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_tool_traces" ADD CONSTRAINT "ai_tool_traces_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_mutation_executions" ADD CONSTRAINT "ai_mutation_executions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "system_configs" ADD CONSTRAINT "system_configs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stored_assets" ADD CONSTRAINT "stored_assets_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "categories" ADD CONSTRAINT "categories_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "brands" ADD CONSTRAINT "brands_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "units" ADD CONSTRAINT "units_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_books" ADD CONSTRAINT "price_books_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
