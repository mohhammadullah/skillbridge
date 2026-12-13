-- Phase 6 (DSC-01): saved searches + search alerts. Additive only.
-- New SEARCH_ALERT notification type (value not referenced by this SQL, so it
-- can share the migration transaction safely) and an empty saved_searches table.

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'SEARCH_ALERT';

-- CreateTable
CREATE TABLE "saved_searches" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT,
    "filters" JSONB NOT NULL,
    "alertEnabled" BOOLEAN NOT NULL DEFAULT false,
    "alertedServiceIds" TEXT[],
    "lastAlertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_searches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_searches_userId_createdAt_idx" ON "saved_searches"("userId", "createdAt");
CREATE INDEX "saved_searches_alertEnabled_idx" ON "saved_searches"("alertEnabled");

-- AddForeignKey
ALTER TABLE "saved_searches" ADD CONSTRAINT "saved_searches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
