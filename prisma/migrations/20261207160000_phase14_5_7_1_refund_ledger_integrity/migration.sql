-- Phase 14.5.7.1: prevent duplicate earning reversal ledger entries for the same logical refund.
-- Detect existing duplicates (never delete automatically).
DO $$
DECLARE dup_count integer;
BEGIN
  SELECT COUNT(*) INTO dup_count FROM (
    SELECT "referenceType", "referenceId", COUNT(*) c
    FROM "ledger_entries"
    WHERE "referenceType" IN ('EARNING_REVERSAL_FREELANCER','EARNING_REVERSAL_SELLER','EARNING_REVERSAL_APPOINTMENT_PROVIDER')
      AND "type" = 'ADJUSTMENT'
    GROUP BY "referenceType", "referenceId"
    HAVING COUNT(*) > 1
  ) d;
  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Duplicate earning reversal ledger entries detected (% groups). Resolve manually before applying uniqueness constraint.', dup_count;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "ledger_entries_unique_earning_reversal"
ON "ledger_entries" ("referenceType", "referenceId")
WHERE "referenceType" IN ('EARNING_REVERSAL_FREELANCER','EARNING_REVERSAL_SELLER','EARNING_REVERSAL_APPOINTMENT_PROVIDER')
  AND "type" = 'ADJUSTMENT';