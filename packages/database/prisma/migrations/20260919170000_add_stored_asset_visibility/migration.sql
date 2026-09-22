DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StoredAssetVisibility') THEN
    CREATE TYPE "StoredAssetVisibility" AS ENUM ('PUBLIC', 'PRIVATE');
  END IF;
END $$;

ALTER TABLE "stored_assets"
  ADD COLUMN IF NOT EXISTS "visibility" "StoredAssetVisibility" NOT NULL DEFAULT 'PUBLIC';

UPDATE "stored_assets"
SET "visibility" = 'PRIVATE'
WHERE "category" IN ('document', 'backup');

CREATE INDEX IF NOT EXISTS "stored_assets_workspaceId_visibility_status_idx"
  ON "stored_assets"("workspaceId", "visibility", "status");
