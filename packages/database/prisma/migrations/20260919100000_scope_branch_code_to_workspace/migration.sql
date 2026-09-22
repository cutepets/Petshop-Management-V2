DROP INDEX IF EXISTS "branches_code_key";

CREATE UNIQUE INDEX "branches_workspaceId_code_key"
    ON "branches"("workspaceId", "code");
