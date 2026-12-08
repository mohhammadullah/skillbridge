-- CreateEnum
CREATE TYPE "LocalBusinessMemberRole" AS ENUM ('OWNER', 'MANAGER', 'STAFF');

-- CreateEnum
CREATE TYPE "LocalBusinessInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateTable
CREATE TABLE "local_business_members" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "LocalBusinessMemberRole" NOT NULL,
    "canManageInquiries" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_business_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_business_invitations" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "LocalBusinessMemberRole" NOT NULL,
    "canManageInquiries" BOOLEAN NOT NULL DEFAULT false,
    "tokenHash" TEXT NOT NULL,
    "status" "LocalBusinessInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "invitedById" TEXT NOT NULL,
    "acceptedById" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_business_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "local_business_members_userId_role_idx" ON "local_business_members"("userId", "role");

-- CreateIndex
CREATE INDEX "local_business_members_businessId_role_idx" ON "local_business_members"("businessId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "local_business_members_businessId_userId_key" ON "local_business_members"("businessId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "local_business_invitations_tokenHash_key" ON "local_business_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "local_business_invitations_businessId_status_createdAt_idx" ON "local_business_invitations"("businessId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "local_business_invitations_email_status_idx" ON "local_business_invitations"("email", "status");

-- AddForeignKey
ALTER TABLE "local_business_members" ADD CONSTRAINT "local_business_members_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "local_businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_members" ADD CONSTRAINT "local_business_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_invitations" ADD CONSTRAINT "local_business_invitations_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "local_businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_invitations" ADD CONSTRAINT "local_business_invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_invitations" ADD CONSTRAINT "local_business_invitations_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
