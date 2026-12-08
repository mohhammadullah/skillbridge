-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PayoutRecipientType" AS ENUM ('FREELANCER', 'SELLER', 'APPOINTMENT_PROVIDER');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- AlterEnum (must be committed before use; Prisma may run in tx on PG12+, so we only add values here)
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'REQUESTED';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

-- AlterTable (additive columns only; default change for status is in follow-up migration)
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "evidenceNote" TEXT;
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "paidAt" TIMESTAMP(3);
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "recipientType" "PayoutRecipientType" NOT NULL DEFAULT 'FREELANCER';
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "payouts" ADD COLUMN IF NOT EXISTS "reviewedById" TEXT;
ALTER TABLE "payouts" ALTER COLUMN "currency" SET DEFAULT 'BDT';

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "payouts_idempotencyKey_key" ON "payouts"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "payouts_recipientType_status_idx" ON "payouts"("recipientType", "status");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payouts_reviewedById_fkey') THEN
    ALTER TABLE "payouts" ADD CONSTRAINT "payouts_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
