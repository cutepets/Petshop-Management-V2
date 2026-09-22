ALTER TABLE "external_connections" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "external_entity_maps" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "external_sync_events" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "external_sync_conflicts" ADD COLUMN "workspaceId" TEXT;

UPDATE "external_connections" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "external_entity_maps" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "external_sync_events" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;
UPDATE "external_sync_conflicts" SET "workspaceId" = 'workspace_default' WHERE "workspaceId" IS NULL;

ALTER TABLE "external_connections" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "external_entity_maps" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "external_sync_events" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "external_sync_conflicts" ALTER COLUMN "workspaceId" SET NOT NULL;

DROP INDEX IF EXISTS "external_connections_provider_tenantDomain_key";
DROP INDEX IF EXISTS "external_connections_provider_isActive_idx";
DROP INDEX IF EXISTS "external_entity_maps_provider_entityType_externalId_key";
DROP INDEX IF EXISTS "external_entity_maps_provider_entityType_localId_idx";
DROP INDEX IF EXISTS "external_entity_maps_syncStatus_idx";
DROP INDEX IF EXISTS "external_sync_events_provider_externalEventId_key";
DROP INDEX IF EXISTS "external_sync_events_provider_topic_idx";
DROP INDEX IF EXISTS "external_sync_events_status_receivedAt_idx";
DROP INDEX IF EXISTS "external_sync_conflicts_provider_entityType_externalId_idx";
DROP INDEX IF EXISTS "external_sync_conflicts_status_idx";

CREATE UNIQUE INDEX "external_connections_workspaceId_provider_tenantDomain_key"
  ON "external_connections"("workspaceId", "provider", "tenantDomain");
CREATE INDEX "external_connections_workspaceId_provider_isActive_idx"
  ON "external_connections"("workspaceId", "provider", "isActive");
CREATE UNIQUE INDEX "external_entity_maps_workspaceId_provider_entityType_externalId_key"
  ON "external_entity_maps"("workspaceId", "provider", "entityType", "externalId");
CREATE INDEX "external_entity_maps_workspaceId_provider_entityType_localId_idx"
  ON "external_entity_maps"("workspaceId", "provider", "entityType", "localId");
CREATE INDEX "external_entity_maps_workspaceId_syncStatus_idx"
  ON "external_entity_maps"("workspaceId", "syncStatus");
CREATE UNIQUE INDEX "external_sync_events_workspaceId_provider_externalEventId_key"
  ON "external_sync_events"("workspaceId", "provider", "externalEventId");
CREATE INDEX "external_sync_events_workspaceId_provider_topic_idx"
  ON "external_sync_events"("workspaceId", "provider", "topic");
CREATE INDEX "external_sync_events_workspaceId_status_receivedAt_idx"
  ON "external_sync_events"("workspaceId", "status", "receivedAt");
CREATE INDEX "external_sync_conflicts_workspaceId_provider_entityType_externalId_idx"
  ON "external_sync_conflicts"("workspaceId", "provider", "entityType", "externalId");
CREATE INDEX "external_sync_conflicts_workspaceId_status_idx"
  ON "external_sync_conflicts"("workspaceId", "status");

ALTER TABLE "external_connections"
  ADD CONSTRAINT "external_connections_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "external_entity_maps"
  ADD CONSTRAINT "external_entity_maps_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "external_sync_events"
  ADD CONSTRAINT "external_sync_events_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "external_sync_conflicts"
  ADD CONSTRAINT "external_sync_conflicts_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
