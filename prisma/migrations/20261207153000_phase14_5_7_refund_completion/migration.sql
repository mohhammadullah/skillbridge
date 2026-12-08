-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "evidenceNote" TEXT,
ADD COLUMN     "manualReference" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- CreateIndex
CREATE INDEX "refunds_reviewedById_createdAt_idx" ON "refunds"("reviewedById", "createdAt");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
