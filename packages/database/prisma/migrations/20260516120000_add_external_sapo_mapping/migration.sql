-- CreateTable
CREATE TABLE "external_connections" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "tenantDomain" TEXT NOT NULL,
    "accessTokenEnc" TEXT,
    "refreshTokenEnc" TEXT,
    "scopes" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'INDEPENDENT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_entity_maps" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "syncStatus" TEXT NOT NULL DEFAULT 'SYNCED',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_entity_maps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_sync_events" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "errorMessage" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_sync_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_sync_conflicts" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_sync_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "external_connections_provider_tenantDomain_key" ON "external_connections"("provider", "tenantDomain");

-- CreateIndex
CREATE INDEX "external_connections_provider_isActive_idx" ON "external_connections"("provider", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "external_entity_maps_provider_entityType_externalId_key" ON "external_entity_maps"("provider", "entityType", "externalId");

-- CreateIndex
CREATE INDEX "external_entity_maps_provider_entityType_localId_idx" ON "external_entity_maps"("provider", "entityType", "localId");

-- CreateIndex
CREATE INDEX "external_entity_maps_syncStatus_idx" ON "external_entity_maps"("syncStatus");

-- CreateIndex
CREATE UNIQUE INDEX "external_sync_events_provider_externalEventId_key" ON "external_sync_events"("provider", "externalEventId");

-- CreateIndex
CREATE INDEX "external_sync_events_provider_topic_idx" ON "external_sync_events"("provider", "topic");

-- CreateIndex
CREATE INDEX "external_sync_events_status_receivedAt_idx" ON "external_sync_events"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "external_sync_conflicts_provider_entityType_externalId_idx" ON "external_sync_conflicts"("provider", "entityType", "externalId");

-- CreateIndex
CREATE INDEX "external_sync_conflicts_status_idx" ON "external_sync_conflicts"("status");
