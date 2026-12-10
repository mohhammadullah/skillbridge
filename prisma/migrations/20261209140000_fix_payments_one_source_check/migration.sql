-- The original payments_one_source_check (phase14_5_3a) counts only
-- order/productOrder/appointment sources and rejects booking-source payments.
-- Replace it (and the duplicate check added by 20261209130000) with a single
-- updated constraint covering all four sources.
ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "payments_one_source_check";
ALTER TABLE "payments" DROP CONSTRAINT IF EXISTS "payments_exactly_one_source";
ALTER TABLE "payments" ADD CONSTRAINT "payments_one_source_check" CHECK (("orderId" IS NOT NULL)::int + ("productOrderId" IS NOT NULL)::int + ("appointmentBookingId" IS NOT NULL)::int + ("bookingId" IS NOT NULL)::int = 1);
