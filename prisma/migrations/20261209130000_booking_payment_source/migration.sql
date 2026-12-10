-- Booking payment source (pay-after-completion for service bookings).
-- Additive only: new nullable columns, FKs (Restrict, mirroring sibling sources),
-- unique indexes, and exactly-one-source CHECKs. No existing rows are rewritten:
-- current payments/earnings each already carry exactly one source.

-- AlterTable (booking price snapshots captured at booking creation)
ALTER TABLE "bookings" ADD COLUMN "priceCentsSnapshot" INTEGER,
ADD COLUMN "currencySnapshot" TEXT,
ADD COLUMN "completedAt" TIMESTAMP(3);

-- AlterTable (payments gain the booking source)
ALTER TABLE "payments" ADD COLUMN "bookingId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "payments_bookingId_key" ON "payments"("bookingId");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one payment source per row (DB-level, not only app code)
ALTER TABLE "payments" ADD CONSTRAINT "payments_exactly_one_source" CHECK (("orderId" IS NOT NULL)::int + ("productOrderId" IS NOT NULL)::int + ("appointmentBookingId" IS NOT NULL)::int + ("bookingId" IS NOT NULL)::int = 1);

-- AlterTable (ledger entries gain the booking source)
ALTER TABLE "ledger_entries" ADD COLUMN "bookingId" TEXT;

-- CreateIndex
CREATE INDEX "ledger_entries_bookingId_createdAt_idx" ON "ledger_entries"("bookingId", "createdAt");

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable (freelancer earnings: order source becomes optional, booking source added)
ALTER TABLE "freelancer_earnings" ALTER COLUMN "orderId" DROP NOT NULL,
ADD COLUMN "bookingId" TEXT;

-- CreateIndex
CREATE INDEX "freelancer_earnings_bookingId_idx" ON "freelancer_earnings"("bookingId");

-- AddForeignKey
ALTER TABLE "freelancer_earnings" ADD CONSTRAINT "freelancer_earnings_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one earning source per row
ALTER TABLE "freelancer_earnings" ADD CONSTRAINT "freelancer_earnings_exactly_one_source" CHECK (("orderId" IS NOT NULL)::int + ("bookingId" IS NOT NULL)::int = 1);
