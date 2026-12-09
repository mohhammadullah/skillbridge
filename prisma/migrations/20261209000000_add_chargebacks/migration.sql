-- CreateEnum
CREATE TYPE "ChargebackStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_PAYEE', 'RESOLVED_CUSTOMER', 'CLOSED_DUPLICATE', 'CLOSED_INVALID');

-- AlterEnum
ALTER TYPE "LedgerEntryType" ADD VALUE 'CHARGEBACK_DEBIT';

-- CreateTable
CREATE TABLE "chargebacks" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'sslcommerz',
    "providerEventId" TEXT,
    "providerReference" TEXT,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "ChargebackStatus" NOT NULL DEFAULT 'OPEN',
    "reason" TEXT,
    "evidenceNote" TEXT,
    "resolutionNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chargebacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chargebacks_paymentId_status_idx" ON "chargebacks"("paymentId", "status");

-- CreateIndex
CREATE INDEX "chargebacks_status_createdAt_idx" ON "chargebacks"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "chargebacks_provider_providerEventId_key" ON "chargebacks"("provider", "providerEventId");

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
