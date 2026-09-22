ALTER TABLE "services"
  ADD COLUMN "categoryId" TEXT,
  ADD COLUMN "image" TEXT,
  ADD COLUMN "costPrice" DOUBLE PRECISION,
  ADD COLUMN "durationMinutes" INTEGER,
  ADD COLUMN "unit" TEXT NOT NULL DEFAULT 'lần',
  ADD COLUMN "vat" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "service_variants"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "costPrice" DOUBLE PRECISION,
  ADD COLUMN "durationMinutes" INTEGER,
  ADD COLUMN "attributes" JSONB,
  ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "service_variants_code_key" ON "service_variants"("code");
CREATE INDEX "services_workspaceId_isActive_idx" ON "services"("workspaceId", "isActive");
CREATE INDEX "services_workspaceId_deletedAt_idx" ON "services"("workspaceId", "deletedAt");
CREATE INDEX "service_variants_serviceId_deletedAt_idx" ON "service_variants"("serviceId", "deletedAt");
