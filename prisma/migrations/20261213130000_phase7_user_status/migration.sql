-- Phase 7 (ADM-01): user suspension status. Additive only.
-- New enum + nullable-safe column with DEFAULT 'ACTIVE' (existing rows backfilled
-- by the default; no other user data touched). Old code ignores the column.

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateIndex
CREATE INDEX "users_status_role_idx" ON "users"("status", "role");
