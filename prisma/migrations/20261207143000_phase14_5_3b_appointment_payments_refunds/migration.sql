-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerEntryType" ADD VALUE 'SELLER_EARNING';
ALTER TYPE "LedgerEntryType" ADD VALUE 'APPOINTMENT_PROVIDER_EARNING';

-- CreateTable
CREATE TABLE "appointment_provider_earnings" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "appointmentBookingId" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "grossAmountCents" INTEGER NOT NULL,
    "platformFeeCents" INTEGER NOT NULL,
    "netAmountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "platformFeeBps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_provider_earnings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "appointment_provider_earnings_paymentId_key" ON "appointment_provider_earnings"("paymentId");

-- CreateIndex
CREATE INDEX "appointment_provider_earnings_providerUserId_createdAt_idx" ON "appointment_provider_earnings"("providerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "appointment_provider_earnings_appointmentBookingId_idx" ON "appointment_provider_earnings"("appointmentBookingId");

-- AddForeignKey
ALTER TABLE "appointment_provider_earnings" ADD CONSTRAINT "appointment_provider_earnings_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_provider_earnings" ADD CONSTRAINT "appointment_provider_earnings_appointmentBookingId_fkey" FOREIGN KEY ("appointmentBookingId") REFERENCES "appointment_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_provider_earnings" ADD CONSTRAINT "appointment_provider_earnings_providerUserId_fkey" FOREIGN KEY ("providerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
