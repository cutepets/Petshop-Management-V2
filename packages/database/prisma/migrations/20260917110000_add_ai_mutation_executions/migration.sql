CREATE TABLE "ai_mutation_executions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "input" JSONB,
    "previewSnapshot" JSONB NOT NULL,
    "output" JSONB,
    "actorRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_mutation_executions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_mutation_executions_userId_idempotencyKey_key" ON "ai_mutation_executions"("userId", "idempotencyKey");
CREATE INDEX "ai_mutation_executions_userId_createdAt_idx" ON "ai_mutation_executions"("userId", "createdAt");
ALTER TABLE "ai_mutation_executions" ADD CONSTRAINT "ai_mutation_executions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
