-- CreateEnum
CREATE TYPE "LocalBusinessStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'SUSPENDED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "LocalBusinessInquiryStatus" AS ENUM ('OPEN', 'RESPONDED', 'CLOSED', 'SPAM');

-- CreateTable
CREATE TABLE "local_business_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "parentId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_business_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_businesses" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "categoryId" TEXT,
    "subcategory" TEXT,
    "logoUrl" TEXT,
    "coverImageUrl" TEXT,
    "phone" TEXT,
    "publicEmail" TEXT,
    "websiteUrl" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "country" TEXT NOT NULL DEFAULT 'BD',
    "division" TEXT,
    "district" TEXT,
    "upazila" TEXT,
    "area" TEXT,
    "postalCode" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    "status" "LocalBusinessStatus" NOT NULL DEFAULT 'DRAFT',
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verificationNote" TEXT,
    "moderationReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "sellerProfileId" TEXT,
    "appointmentProviderProfileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_businesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_business_hours" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "openTime" TEXT NOT NULL,
    "closeTime" TEXT NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_business_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_business_hour_overrides" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT true,
    "openTime" TEXT,
    "closeTime" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_business_hour_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_business_inquiries" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "contactPhone" TEXT,
    "status" "LocalBusinessInquiryStatus" NOT NULL DEFAULT 'OPEN',
    "ownerNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_business_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "local_business_categories_slug_key" ON "local_business_categories"("slug");

-- CreateIndex
CREATE INDEX "local_business_categories_parentId_isActive_sortOrder_idx" ON "local_business_categories"("parentId", "isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "local_businesses_slug_key" ON "local_businesses"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "local_businesses_sellerProfileId_key" ON "local_businesses"("sellerProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "local_businesses_appointmentProviderProfileId_key" ON "local_businesses"("appointmentProviderProfileId");

-- CreateIndex
CREATE INDEX "local_businesses_ownerId_createdAt_idx" ON "local_businesses"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "local_businesses_status_categoryId_idx" ON "local_businesses"("status", "categoryId");

-- CreateIndex
CREATE INDEX "local_businesses_country_division_district_upazila_idx" ON "local_businesses"("country", "division", "district", "upazila");

-- CreateIndex
CREATE INDEX "local_businesses_latitude_longitude_idx" ON "local_businesses"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "local_business_hours_businessId_dayOfWeek_idx" ON "local_business_hours"("businessId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "local_business_hour_overrides_businessId_date_idx" ON "local_business_hour_overrides"("businessId", "date");

-- CreateIndex
CREATE INDEX "local_business_inquiries_businessId_createdAt_idx" ON "local_business_inquiries"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "local_business_inquiries_senderId_createdAt_idx" ON "local_business_inquiries"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "local_business_inquiries_status_createdAt_idx" ON "local_business_inquiries"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "local_business_categories" ADD CONSTRAINT "local_business_categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "local_business_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_businesses" ADD CONSTRAINT "local_businesses_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_businesses" ADD CONSTRAINT "local_businesses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "local_business_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_businesses" ADD CONSTRAINT "local_businesses_sellerProfileId_fkey" FOREIGN KEY ("sellerProfileId") REFERENCES "seller_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_businesses" ADD CONSTRAINT "local_businesses_appointmentProviderProfileId_fkey" FOREIGN KEY ("appointmentProviderProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_hours" ADD CONSTRAINT "local_business_hours_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "local_businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_hour_overrides" ADD CONSTRAINT "local_business_hour_overrides_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "local_businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_inquiries" ADD CONSTRAINT "local_business_inquiries_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "local_businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_business_inquiries" ADD CONSTRAINT "local_business_inquiries_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
