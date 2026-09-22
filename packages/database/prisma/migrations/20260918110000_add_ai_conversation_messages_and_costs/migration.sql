CREATE TABLE "ai_conversation_messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "runId" TEXT,
    "sequence" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_conversation_messages_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ai_runs"
  ADD COLUMN "definitionId" TEXT,
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "model" TEXT,
  ADD COLUMN "credentialScope" TEXT,
  ADD COLUMN "attempt" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "inputTokens" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "outputTokens" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "totalTokens" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "estimatedCostUsd" DOUBLE PRECISION,
  ADD COLUMN "costCurrency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "ai_conversation_messages_conversationId_sequence_key"
  ON "ai_conversation_messages"("conversationId", "sequence");
CREATE INDEX "ai_conversation_messages_conversationId_createdAt_idx"
  ON "ai_conversation_messages"("conversationId", "createdAt");
CREATE INDEX "ai_runs_userId_provider_createdAt_idx"
  ON "ai_runs"("userId", "provider", "createdAt");
CREATE INDEX "ai_runs_userId_estimatedCostUsd_createdAt_idx"
  ON "ai_runs"("userId", "estimatedCostUsd", "createdAt");

ALTER TABLE "ai_conversation_messages"
  ADD CONSTRAINT "ai_conversation_messages_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
