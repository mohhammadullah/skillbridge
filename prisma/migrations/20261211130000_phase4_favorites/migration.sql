-- Phase 4 (LOC-02): favorites (saved items) with polymorphic targets.
-- targetId has no FK by design (polymorphic, cf. notifications resourceId);
-- visibility of the target is enforced in the service layer at toggle/list time.
CREATE TYPE "FavoriteTargetType" AS ENUM ('SERVICE', 'PRODUCT', 'APPOINTMENT_SERVICE', 'PROVIDER', 'LOCAL_BUSINESS');

-- CreateTable
CREATE TABLE "favorites" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetType" "FavoriteTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "favorites_userId_targetType_targetId_key" ON "favorites"("userId", "targetType", "targetId");
CREATE INDEX "favorites_userId_targetType_createdAt_idx" ON "favorites"("userId", "targetType", "createdAt");
CREATE INDEX "favorites_targetType_targetId_idx" ON "favorites"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
