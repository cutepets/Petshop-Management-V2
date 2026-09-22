-- Promote customers and pets to first-class workspace-owned records.
ALTER TABLE "customers" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "pets" ADD COLUMN "workspaceId" TEXT;

UPDATE "customers" AS c
SET "workspaceId" = COALESCE(b."workspaceId", 'workspace_default')
FROM "branches" AS b
WHERE c."branchId" = b."id" AND c."workspaceId" IS NULL;

UPDATE "customers"
SET "workspaceId" = 'workspace_default'
WHERE "workspaceId" IS NULL;

UPDATE "pets" AS p
SET "workspaceId" = COALESCE(
  c."workspaceId",
  (SELECT b."workspaceId" FROM "branches" AS b WHERE b."id" = p."branchId"),
  'workspace_default'
)
FROM "customers" AS c
WHERE p."customerId" = c."id" AND p."workspaceId" IS NULL;

UPDATE "pets"
SET "workspaceId" = 'workspace_default'
WHERE "workspaceId" IS NULL;

ALTER TABLE "customers" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "pets" ALTER COLUMN "workspaceId" SET NOT NULL;

DROP INDEX IF EXISTS "customers_customerCode_key";
DROP INDEX IF EXISTS "customers_phone_key";
DROP INDEX IF EXISTS "pets_petCode_key";
DROP INDEX IF EXISTS "customers_phone_idx";
DROP INDEX IF EXISTS "customers_customerCode_idx";
DROP INDEX IF EXISTS "pets_petCode_idx";

CREATE UNIQUE INDEX "customers_workspaceId_customerCode_key"
  ON "customers"("workspaceId", "customerCode");
CREATE UNIQUE INDEX "customers_workspaceId_phone_key"
  ON "customers"("workspaceId", "phone");
CREATE UNIQUE INDEX "pets_workspaceId_petCode_key"
  ON "pets"("workspaceId", "petCode");
CREATE INDEX "customers_workspaceId_idx" ON "customers"("workspaceId");
CREATE INDEX "customers_workspaceId_phone_idx" ON "customers"("workspaceId", "phone");
CREATE INDEX "customers_workspaceId_customerCode_idx" ON "customers"("workspaceId", "customerCode");
CREATE INDEX "pets_workspaceId_idx" ON "pets"("workspaceId");
CREATE INDEX "pets_workspaceId_petCode_idx" ON "pets"("workspaceId", "petCode");

ALTER TABLE "customers"
  ADD CONSTRAINT "customers_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pets"
  ADD CONSTRAINT "pets_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
