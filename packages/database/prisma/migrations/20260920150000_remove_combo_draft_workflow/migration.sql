WITH latest_draft AS (
  SELECT DISTINCT ON ("comboId") "comboId", "id"
  FROM "combo_versions"
  WHERE "status"::text = 'DRAFT'
  ORDER BY "comboId", "version" DESC
)
UPDATE "combo_versions" AS version
SET "status" = 'ARCHIVED'::"ComboVersionStatus"
WHERE version."status"::text = 'PUBLISHED'
  AND EXISTS (
    SELECT 1
    FROM latest_draft
    WHERE latest_draft."comboId" = version."comboId"
  );

WITH latest_draft AS (
  SELECT DISTINCT ON ("comboId") "id"
  FROM "combo_versions"
  WHERE "status"::text = 'DRAFT'
  ORDER BY "comboId", "version" DESC
)
UPDATE "combo_versions" AS version
SET
  "status" = 'PUBLISHED'::"ComboVersionStatus",
  "publishedAt" = COALESCE("publishedAt", CURRENT_TIMESTAMP),
  "publishedBy" = COALESCE("publishedBy", 'system:migration')
WHERE version."id" IN (SELECT "id" FROM latest_draft);

UPDATE "combo_versions"
SET "status" = 'ARCHIVED'::"ComboVersionStatus"
WHERE "status"::text = 'DRAFT';

ALTER TABLE "combo_versions"
  ALTER COLUMN "status" DROP DEFAULT;

DROP INDEX IF EXISTS "combo_versions_one_published_per_combo_idx";

CREATE TYPE "ComboVersionStatus_v2" AS ENUM ('PUBLISHED', 'ARCHIVED');

ALTER TABLE "combo_versions"
  ALTER COLUMN "status" TYPE "ComboVersionStatus_v2"
  USING ("status"::text::"ComboVersionStatus_v2");

DROP TYPE "ComboVersionStatus";
ALTER TYPE "ComboVersionStatus_v2" RENAME TO "ComboVersionStatus";

ALTER TABLE "combo_versions"
  ALTER COLUMN "status" SET DEFAULT 'PUBLISHED';

CREATE UNIQUE INDEX "combo_versions_one_published_per_combo_idx"
  ON "combo_versions"("comboId")
  WHERE "status" = 'PUBLISHED';
