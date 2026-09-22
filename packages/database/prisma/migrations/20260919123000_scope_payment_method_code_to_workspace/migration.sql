DROP INDEX IF EXISTS "payment_methods_code_key";
CREATE UNIQUE INDEX "payment_methods_workspaceId_code_key" ON "payment_methods"("workspaceId", "code");
