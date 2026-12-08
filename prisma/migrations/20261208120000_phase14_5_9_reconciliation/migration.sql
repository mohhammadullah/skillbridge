-- CreateEnum
CREATE TYPE "ReconciliationRunStatus" AS ENUM ('COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReconciliationSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" TEXT NOT NULL,
    "triggeredById" TEXT NOT NULL,
    "status" "ReconciliationRunStatus" NOT NULL DEFAULT 'COMPLETED',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "summary" JSONB,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_findings" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "severity" "ReconciliationSeverity" NOT NULL,
    "category" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "paymentId" TEXT,
    "amountCents" INTEGER,
    "currency" TEXT,
    "message" TEXT NOT NULL,
    "details" JSONB,
    "manualReviewRequired" BOOLEAN NOT NULL DEFAULT true,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_findings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reconciliation_runs_triggeredById_startedAt_idx" ON "reconciliation_runs"("triggeredById", "startedAt");
CREATE INDEX "reconciliation_runs_startedAt_idx" ON "reconciliation_runs"("startedAt");
CREATE INDEX "reconciliation_findings_runId_severity_createdAt_idx" ON "reconciliation_findings"("runId", "severity", "createdAt");
CREATE INDEX "reconciliation_findings_runId_category_createdAt_idx" ON "reconciliation_findings"("runId", "category", "createdAt");
CREATE INDEX "reconciliation_findings_reviewedAt_idx" ON "reconciliation_findings"("reviewedAt");
CREATE INDEX "reconciliation_findings_code_createdAt_idx" ON "reconciliation_findings"("code", "createdAt");

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reconciliation_findings" ADD CONSTRAINT "reconciliation_findings_runId_fkey" FOREIGN KEY ("runId") REFERENCES "reconciliation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reconciliation_findings" ADD CONSTRAINT "reconciliation_findings_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;