-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "appointmentBookingId" TEXT,
ADD COLUMN     "productOrderId" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "appointmentBookingId" TEXT,
ADD COLUMN     "productOrderId" TEXT,
ALTER COLUMN "orderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "seller_earnings" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "productOrderId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "grossAmountCents" INTEGER NOT NULL,
    "platformFeeCents" INTEGER NOT NULL,
    "netAmountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "platformFeeBps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_earnings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_earnings_paymentId_key" ON "seller_earnings"("paymentId");

-- CreateIndex
CREATE INDEX "seller_earnings_sellerId_createdAt_idx" ON "seller_earnings"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "seller_earnings_productOrderId_idx" ON "seller_earnings"("productOrderId");

-- CreateIndex
CREATE INDEX "ledger_entries_productOrderId_createdAt_idx" ON "ledger_entries"("productOrderId", "createdAt");

-- CreateIndex
CREATE INDEX "ledger_entries_appointmentBookingId_createdAt_idx" ON "ledger_entries"("appointmentBookingId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "payments_productOrderId_key" ON "payments"("productOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_appointmentBookingId_key" ON "payments"("appointmentBookingId");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_productOrderId_fkey" FOREIGN KEY ("productOrderId") REFERENCES "product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_appointmentBookingId_fkey" FOREIGN KEY ("appointmentBookingId") REFERENCES "appointment_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_productOrderId_fkey" FOREIGN KEY ("productOrderId") REFERENCES "product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_appointmentBookingId_fkey" FOREIGN KEY ("appointmentBookingId") REFERENCES "appointment_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_earnings" ADD CONSTRAINT "seller_earnings_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_earnings" ADD CONSTRAINT "seller_earnings_productOrderId_fkey" FOREIGN KEY ("productOrderId") REFERENCES "product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_earnings" ADD CONSTRAINT "seller_earnings_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Enforce exactly one payable source per payment (Order OR ProductOrder OR AppointmentBooking).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_one_source_check') THEN
    ALTER TABLE "payments"
      ADD CONSTRAINT "payments_one_source_check"
      CHECK (
        (CASE WHEN "orderId" IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN "productOrderId" IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN "appointmentBookingId" IS NOT NULL THEN 1 ELSE 0 END) = 1
      );
  END IF;
END $$;
