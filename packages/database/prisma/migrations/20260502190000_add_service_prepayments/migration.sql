CREATE TYPE "ServicePrepaymentStatus" AS ENUM ('OPEN', 'PARTIALLY_APPLIED', 'APPLIED', 'CANCELLED');
CREATE TYPE "ServicePrepaymentServiceType" AS ENUM ('HOTEL');

CREATE TABLE "service_prepayments" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "serviceType" "ServicePrepaymentServiceType" NOT NULL,
    "status" "ServicePrepaymentStatus" NOT NULL DEFAULT 'OPEN',
    "collectedAmount" DOUBLE PRECISION NOT NULL,
    "appliedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "remainingAmount" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "createdBy" TEXT,
    "orderId" TEXT,
    "hotelStayId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "service_prepayments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "service_prepayment_allocations" (
    "id" TEXT NOT NULL,
    "servicePrepaymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "hotelStayId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "service_prepayment_allocations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "order_payments" ADD COLUMN "servicePrepaymentId" TEXT;
ALTER TABLE "transactions" ADD COLUMN "servicePrepaymentId" TEXT;

CREATE UNIQUE INDEX "service_prepayments_code_key" ON "service_prepayments"("code");
CREATE INDEX "service_prepayments_branchId_serviceType_status_idx" ON "service_prepayments"("branchId", "serviceType", "status");
CREATE INDEX "service_prepayments_customerId_petId_status_idx" ON "service_prepayments"("customerId", "petId", "status");
CREATE INDEX "service_prepayments_orderId_idx" ON "service_prepayments"("orderId");
CREATE INDEX "service_prepayments_hotelStayId_idx" ON "service_prepayments"("hotelStayId");
CREATE INDEX "service_prepayment_allocations_servicePrepaymentId_idx" ON "service_prepayment_allocations"("servicePrepaymentId");
CREATE INDEX "service_prepayment_allocations_orderId_idx" ON "service_prepayment_allocations"("orderId");
CREATE INDEX "service_prepayment_allocations_hotelStayId_idx" ON "service_prepayment_allocations"("hotelStayId");
CREATE INDEX "order_payments_servicePrepaymentId_idx" ON "order_payments"("servicePrepaymentId");
CREATE INDEX "transactions_servicePrepaymentId_idx" ON "transactions"("servicePrepaymentId");

ALTER TABLE "service_prepayments" ADD CONSTRAINT "service_prepayments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_prepayments" ADD CONSTRAINT "service_prepayments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_prepayments" ADD CONSTRAINT "service_prepayments_petId_fkey" FOREIGN KEY ("petId") REFERENCES "pets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_prepayments" ADD CONSTRAINT "service_prepayments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "service_prepayments" ADD CONSTRAINT "service_prepayments_hotelStayId_fkey" FOREIGN KEY ("hotelStayId") REFERENCES "hotel_stays"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "service_prepayment_allocations" ADD CONSTRAINT "service_prepayment_allocations_servicePrepaymentId_fkey" FOREIGN KEY ("servicePrepaymentId") REFERENCES "service_prepayments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_prepayment_allocations" ADD CONSTRAINT "service_prepayment_allocations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_prepayment_allocations" ADD CONSTRAINT "service_prepayment_allocations_hotelStayId_fkey" FOREIGN KEY ("hotelStayId") REFERENCES "hotel_stays"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "order_payments" ADD CONSTRAINT "order_payments_servicePrepaymentId_fkey" FOREIGN KEY ("servicePrepaymentId") REFERENCES "service_prepayments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_servicePrepaymentId_fkey" FOREIGN KEY ("servicePrepaymentId") REFERENCES "service_prepayments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
