ALTER TABLE "ai_conversations" ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "ai_conversations_workspaceId_archivedAt_updatedAt_idx"
ON "ai_conversations"("workspaceId", "archivedAt", "updatedAt");
