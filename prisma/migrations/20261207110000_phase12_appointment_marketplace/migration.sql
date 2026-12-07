CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateEnum
CREATE TYPE "AppointmentMode" AS ENUM ('ONLINE', 'IN_PERSON', 'BOTH');

-- CreateEnum
CREATE TYPE "AppointmentServiceStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AppointmentBookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'RESCHEDULE_REQUESTED', 'COMPLETED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "appointment_provider_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "contactEmail" TEXT,
    "phone" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "bookingNoticeMins" INTEGER NOT NULL DEFAULT 60,
    "maxAdvanceDays" INTEGER NOT NULL DEFAULT 60,
    "defaultDurationMin" INTEGER NOT NULL DEFAULT 30,
    "bufferMin" INTEGER NOT NULL DEFAULT 0,
    "cancellationPolicy" TEXT,
    "acceptsOnline" BOOLEAN NOT NULL DEFAULT true,
    "acceptsInPerson" BOOLEAN NOT NULL DEFAULT false,
    "locationLabel" TEXT,
    "meetingInstructions" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_provider_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_services" (
    "id" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT,
    "durationMin" INTEGER NOT NULL,
    "priceMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "imageUrl" TEXT,
    "mode" "AppointmentMode" NOT NULL DEFAULT 'ONLINE',
    "locationLabel" TEXT,
    "preparationNotes" TEXT,
    "status" "AppointmentServiceStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_availability_rules" (
    "id" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_availability_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_availability_overrides" (
    "id" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT false,
    "startTime" TEXT,
    "endTime" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_availability_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_blocked_periods" (
    "id" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_blocked_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_bookings" (
    "id" TEXT NOT NULL,
    "bookingNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "timezoneSnapshot" TEXT NOT NULL,
    "mode" "AppointmentMode" NOT NULL,
    "locationSnapshot" TEXT,
    "meetingInstructionsSnapshot" TEXT,
    "priceMinorSnapshot" INTEGER NOT NULL,
    "currencySnapshot" TEXT NOT NULL,
    "durationMinSnapshot" INTEGER NOT NULL,
    "customerNotes" TEXT,
    "providerNotes" TEXT,
    "status" "AppointmentBookingStatus" NOT NULL DEFAULT 'PENDING',
    "cancelReason" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledByUserId" TEXT,
    "rescheduleRequestedStartAt" TIMESTAMPTZ(3),
    "rescheduleRequestedEndAt" TIMESTAMPTZ(3),
    "rescheduleRequestedByUserId" TEXT,
    "rescheduleNote" TEXT,
    "completedAt" TIMESTAMPTZ(3),
    "confirmedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "appointment_provider_profiles_userId_key" ON "appointment_provider_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_provider_profiles_slug_key" ON "appointment_provider_profiles"("slug");

-- CreateIndex
CREATE INDEX "appointment_provider_profiles_isActive_createdAt_idx" ON "appointment_provider_profiles"("isActive", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_services_slug_key" ON "appointment_services"("slug");

-- CreateIndex
CREATE INDEX "appointment_services_providerProfileId_status_idx" ON "appointment_services"("providerProfileId", "status");

-- CreateIndex
CREATE INDEX "appointment_services_status_category_createdAt_idx" ON "appointment_services"("status", "category", "createdAt");

-- CreateIndex
CREATE INDEX "appointment_services_providerUserId_createdAt_idx" ON "appointment_services"("providerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "appointment_availability_rules_providerProfileId_dayOfWeek__idx" ON "appointment_availability_rules"("providerProfileId", "dayOfWeek", "isActive");

-- CreateIndex
CREATE INDEX "appointment_availability_overrides_providerProfileId_date_idx" ON "appointment_availability_overrides"("providerProfileId", "date");

-- CreateIndex
CREATE INDEX "appointment_blocked_periods_providerProfileId_startAt_endAt_idx" ON "appointment_blocked_periods"("providerProfileId", "startAt", "endAt");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_bookings_bookingNumber_key" ON "appointment_bookings"("bookingNumber");

-- CreateIndex
CREATE INDEX "appointment_bookings_customerId_startAt_idx" ON "appointment_bookings"("customerId", "startAt");

-- CreateIndex
CREATE INDEX "appointment_bookings_providerUserId_startAt_idx" ON "appointment_bookings"("providerUserId", "startAt");

-- CreateIndex
CREATE INDEX "appointment_bookings_serviceId_startAt_idx" ON "appointment_bookings"("serviceId", "startAt");

-- CreateIndex
CREATE INDEX "appointment_bookings_status_startAt_idx" ON "appointment_bookings"("status", "startAt");

-- AddForeignKey
ALTER TABLE "appointment_provider_profiles" ADD CONSTRAINT "appointment_provider_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_providerUserId_fkey" FOREIGN KEY ("providerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_availability_rules" ADD CONSTRAINT "appointment_availability_rules_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_availability_overrides" ADD CONSTRAINT "appointment_availability_overrides_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_blocked_periods" ADD CONSTRAINT "appointment_blocked_periods_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_bookings" ADD CONSTRAINT "appointment_bookings_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_bookings" ADD CONSTRAINT "appointment_bookings_providerUserId_fkey" FOREIGN KEY ("providerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_bookings" ADD CONSTRAINT "appointment_bookings_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "appointment_provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_bookings" ADD CONSTRAINT "appointment_bookings_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "appointment_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Prevent overlapping active appointments for the same provider (concurrency-safe DB guard)
ALTER TABLE "appointment_bookings"
ADD CONSTRAINT "appointment_bookings_no_overlap"
EXCLUDE USING gist (
  "providerUserId" WITH =,
  tstzrange("startAt", "endAt", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED', 'RESCHEDULE_REQUESTED'));
