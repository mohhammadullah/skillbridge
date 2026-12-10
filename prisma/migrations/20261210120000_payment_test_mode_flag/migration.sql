-- Separate test-mode payments from real financial records.
-- Additive only: existing rows default to real (false); historical Stripe
-- TEST-mode sessions/attempts (cs_test_*) are backfilled to true.
ALTER TABLE "payments" ADD COLUMN "isTestMode" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "payments_isTestMode_status_createdAt_idx" ON "payments"("isTestMode", "status", "createdAt");

UPDATE "payments" p
SET "isTestMode" = true
WHERE p."provider" = 'stripe'
  AND (
    p."providerReference" LIKE 'cs_test%'
    OR EXISTS (
      SELECT 1 FROM "payment_attempts" a
      WHERE a."paymentId" = p."id" AND a."providerSessionId" LIKE 'cs_test%'
    )
  );
