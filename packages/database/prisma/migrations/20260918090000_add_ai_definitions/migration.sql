CREATE TABLE "ai_definitions" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "systemPrompt" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    "factoryVersion" INTEGER NOT NULL DEFAULT 1,
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "maxInputChars" INTEGER NOT NULL DEFAULT 12000,
    "maxOutputTokens" INTEGER NOT NULL DEFAULT 4096,
    "timeoutMs" INTEGER NOT NULL DEFAULT 30000,
    "requestsPerMinute" INTEGER NOT NULL DEFAULT 30,
    "dailyTokenLimit" INTEGER NOT NULL DEFAULT 100000,
    "maxToolCalls" INTEGER NOT NULL DEFAULT 10,
    "maxConversationMessages" INTEGER NOT NULL DEFAULT 50,
    "allowedToolNames" JSONB NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_definitions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_definitions_key_key" ON "ai_definitions"("key");
CREATE INDEX "ai_definitions_enabled_source_idx" ON "ai_definitions"("enabled", "source");
CREATE INDEX "ai_definitions_provider_enabled_idx" ON "ai_definitions"("provider", "enabled");

CREATE TABLE "ai_definition_revisions" (
    "id" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changedBy" TEXT,
    "changeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_definition_revisions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_definition_revisions_definitionId_revision_key"
  ON "ai_definition_revisions"("definitionId", "revision");
CREATE INDEX "ai_definition_revisions_definitionId_createdAt_idx"
  ON "ai_definition_revisions"("definitionId", "createdAt");

ALTER TABLE "ai_definition_revisions"
  ADD CONSTRAINT "ai_definition_revisions_definitionId_fkey"
  FOREIGN KEY ("definitionId") REFERENCES "ai_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
