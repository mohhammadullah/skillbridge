-- Phase 4 (REV-01): product-order reviews as a third review source.
-- Additive only: new nullable column; existing order/booking reviews unaffected.
-- The exactly-one-source CHECK is dropped and re-added with the third term.

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN "productOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "reviews_productOrderId_reviewerId_key" ON "reviews"("productOrderId", "reviewerId");
CREATE INDEX "reviews_productOrderId_idx" ON "reviews"("productOrderId");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_productOrderId_fkey" FOREIGN KEY ("productOrderId") REFERENCES "product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Exactly one review source per row (order, booking, or product order)
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_exactly_one_source",
ADD CONSTRAINT "reviews_exactly_one_source" CHECK (("orderId" IS NOT NULL)::int + ("bookingId" IS NOT NULL)::int + ("productOrderId" IS NOT NULL)::int = 1);
