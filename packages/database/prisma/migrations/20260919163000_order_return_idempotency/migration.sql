ALTER TABLE "order_return_requests" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "order_return_requests_orderId_idempotencyKey_key"
  ON "order_return_requests"("orderId", "idempotencyKey");
