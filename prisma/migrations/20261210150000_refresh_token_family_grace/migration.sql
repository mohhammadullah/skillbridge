-- Refresh-token rotation grace (Phase 1 AUTH-01): family-scoped rotation with
-- a short previous-token grace window so concurrent requests/tabs sharing one
-- session do not trigger theft revocation. Additive only.
ALTER TABLE "refresh_tokens" ADD COLUMN "familyId" TEXT;
ALTER TABLE "refresh_tokens" ADD COLUMN "replacedByHash" TEXT;
ALTER TABLE "refresh_tokens" ADD COLUMN "revokedReason" TEXT;

CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

-- Legacy rows become their own family roots; revokedReason stays NULL for
-- pre-existing revocations (no grace eligibility without replacedByHash).
UPDATE "refresh_tokens" SET "familyId" = "id" WHERE "familyId" IS NULL;
