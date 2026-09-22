ALTER TABLE "refresh_tokens"
    ADD COLUMN "sessionId" TEXT,
    ADD COLUMN "workspaceId" TEXT,
    ADD COLUMN "revokedAt" TIMESTAMP(3);

UPDATE "refresh_tokens"
SET "sessionId" = "id"
WHERE "sessionId" IS NULL;

ALTER TABLE "refresh_tokens"
    ALTER COLUMN "sessionId" SET NOT NULL;

CREATE INDEX "refresh_tokens_sessionId_idx" ON "refresh_tokens"("sessionId");
CREATE INDEX "refresh_tokens_userId_workspaceId_idx" ON "refresh_tokens"("userId", "workspaceId");

ALTER TABLE "activity_logs"
    ADD COLUMN "workspaceId" TEXT,
    ADD COLUMN "branchId" TEXT,
    ADD COLUMN "requestId" TEXT,
    ADD COLUMN "sessionId" TEXT;

CREATE INDEX "activity_logs_workspaceId_createdAt_idx" ON "activity_logs"("workspaceId", "createdAt");
CREATE INDEX "activity_logs_requestId_idx" ON "activity_logs"("requestId");
CREATE INDEX "activity_logs_sessionId_idx" ON "activity_logs"("sessionId");
