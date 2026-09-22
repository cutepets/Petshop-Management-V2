ALTER TABLE "ai_provider_credentials"
  ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 1;

DROP INDEX IF EXISTS "ai_provider_credentials_definitionId_key";

WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt", "id") AS "rank"
  FROM "ai_provider_credentials"
)
UPDATE "ai_provider_credentials" AS credentials
SET "priority" = ranked."rank"
FROM ranked
WHERE credentials."id" = ranked."id";

CREATE INDEX "ai_provider_credentials_definitionId_priority_idx"
  ON "ai_provider_credentials"("definitionId", "priority");
