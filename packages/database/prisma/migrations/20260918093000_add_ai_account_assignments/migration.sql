CREATE TABLE "ai_account_assignments" (
    "id" TEXT NOT NULL,
    "accountUserId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "assignedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_account_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_account_assignments_accountUserId_definitionId_key"
  ON "ai_account_assignments"("accountUserId", "definitionId");
CREATE INDEX "ai_account_assignments_accountUserId_priority_idx"
  ON "ai_account_assignments"("accountUserId", "priority");
CREATE INDEX "ai_account_assignments_definitionId_enabled_idx"
  ON "ai_account_assignments"("definitionId", "enabled");

ALTER TABLE "ai_account_assignments"
  ADD CONSTRAINT "ai_account_assignments_accountUserId_fkey"
  FOREIGN KEY ("accountUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_account_assignments"
  ADD CONSTRAINT "ai_account_assignments_definitionId_fkey"
  FOREIGN KEY ("definitionId") REFERENCES "ai_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_account_assignments"
  ADD CONSTRAINT "ai_account_assignments_assignedBy_fkey"
  FOREIGN KEY ("assignedBy") REFERENCES "users"("id") ON UPDATE CASCADE;
