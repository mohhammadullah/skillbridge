-- F-1: additive ARCHIVED service status (soft-archive lifecycle for services with bookings).
-- NOTE: ADD VALUE only; the new value is not referenced inside this migration (PG12+ safe in tx).
ALTER TYPE "ServiceStatus" ADD VALUE 'ARCHIVED';

-- F-5: reviews gain an optional service-booking source (exactly one of orderId / bookingId).
-- AlterTable
ALTER TABLE "reviews" ALTER COLUMN "orderId" DROP NOT NULL,
ADD COLUMN "bookingId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "reviews_bookingId_reviewerId_key" ON "reviews"("bookingId", "reviewerId");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one review source per row (enforced at DB level, not only in app code)
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_exactly_one_source" CHECK (("orderId" IS NOT NULL)::int + ("bookingId" IS NOT NULL)::int = 1);
