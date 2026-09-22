ALTER TABLE "bank_transactions" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "payment_webhook_events" ADD COLUMN "workspaceId" TEXT;

UPDATE "bank_transactions" AS bt
SET "workspaceId" = COALESCE(
  (SELECT b."workspaceId" FROM "payment_intents" pi JOIN "orders" o ON o."id" = pi."orderId" JOIN "branches" b ON b."id" = o."branchId" WHERE pi."id" = bt."matchedPaymentIntentId"),
  (SELECT b."workspaceId" FROM "orders" o JOIN "branches" b ON b."id" = o."branchId" WHERE o."id" = bt."matchedOrderId"),
  (SELECT pm."workspaceId" FROM "payment_methods" pm WHERE pm."id" = bt."matchedPaymentMethodId"),
  'workspace_default'
);

UPDATE "payment_webhook_events" AS pwe
SET "workspaceId" = COALESCE(
  (SELECT b."workspaceId" FROM "payment_intents" pi JOIN "orders" o ON o."id" = pi."orderId" JOIN "branches" b ON b."id" = o."branchId" WHERE pi."id" = pwe."matchedPaymentIntentId"),
  (SELECT b."workspaceId" FROM "orders" o JOIN "branches" b ON b."id" = o."branchId" WHERE o."id" = pwe."matchedOrderId"),
  (SELECT pm."workspaceId" FROM "payment_methods" pm WHERE pm."id" = pwe."matchedPaymentMethodId"),
  'workspace_default'
);

ALTER TABLE "bank_transactions" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "payment_webhook_events" ALTER COLUMN "workspaceId" SET NOT NULL;

CREATE INDEX "bank_transactions_workspaceId_createdAt_idx" ON "bank_transactions"("workspaceId", "createdAt");
CREATE INDEX "payment_webhook_events_workspaceId_createdAt_idx" ON "payment_webhook_events"("workspaceId", "createdAt");

ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
