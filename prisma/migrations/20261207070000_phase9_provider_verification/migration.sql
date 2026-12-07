-- CreateEnum
CREATE TYPE "ProviderVerificationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'NEEDS_INFORMATION', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProviderVerificationType" AS ENUM ('SERVICE_PROVIDER', 'FREELANCER', 'BUSINESS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'VERIFICATION_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'VERIFICATION_UNDER_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE 'VERIFICATION_NEEDS_INFORMATION';
ALTER TYPE "NotificationType" ADD VALUE 'VERIFICATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE 'VERIFICATION_REJECTED';

-- CreateTable
CREATE TABLE "provider_verifications" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "type" "ProviderVerificationType" NOT NULL DEFAULT 'FREELANCER',
    "status" "ProviderVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "fullName" TEXT NOT NULL,
    "businessName" TEXT,
    "professionalTitle" TEXT,
    "bio" TEXT NOT NULL,
    "experienceSummary" TEXT NOT NULL,
    "skills" TEXT[],
    "serviceCategories" TEXT[],
    "portfolioUrl" TEXT,
    "profileUrl" TEXT,
    "adminNote" TEXT,
    "rejectionReason" TEXT,
    "reviewedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "provider_verifications_applicantId_createdAt_idx" ON "provider_verifications"("applicantId", "createdAt");

-- CreateIndex
CREATE INDEX "provider_verifications_status_createdAt_idx" ON "provider_verifications"("status", "createdAt");

-- CreateIndex
CREATE INDEX "provider_verifications_type_status_idx" ON "provider_verifications"("type", "status");

-- AddForeignKey
ALTER TABLE "provider_verifications" ADD CONSTRAINT "provider_verifications_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_verifications" ADD CONSTRAINT "provider_verifications_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prevent multiple active/approved verification applications for same applicant and type
CREATE UNIQUE INDEX "provider_verifications_active_applicant_type_unique" ON "provider_verifications"("applicantId", "type") WHERE "status" IN ('PENDING','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED');