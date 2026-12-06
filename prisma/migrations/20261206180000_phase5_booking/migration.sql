-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- Required for exclusion constraint on (equality + range).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateTable
CREATE TABLE "freelancer_availabilities" (
    "id" TEXT NOT NULL,
    "freelancerId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    "slotDurationMinutes" INTEGER NOT NULL DEFAULT 60,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "freelancer_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelancer_weekly_availabilities" (
    "id" TEXT NOT NULL,
    "availabilityId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "freelancer_weekly_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "freelancer_availability_exceptions" (
    "id" TEXT NOT NULL,
    "freelancerId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT false,
    "startTime" TEXT,
    "endTime" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "freelancer_availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "freelancerId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'REQUESTED',
    "customerNotes" TEXT,
    "freelancerNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bookings_end_after_start" CHECK ("endAt" > "startAt")
);

-- CreateIndex
CREATE UNIQUE INDEX "freelancer_availabilities_freelancerId_key" ON "freelancer_availabilities"("freelancerId");

-- CreateIndex
CREATE INDEX "freelancer_weekly_availabilities_availabilityId_dayOfWeek_idx" ON "freelancer_weekly_availabilities"("availabilityId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "freelancer_availability_exceptions_freelancerId_date_idx" ON "freelancer_availability_exceptions"("freelancerId", "date");

-- CreateIndex
CREATE INDEX "bookings_customerId_startAt_idx" ON "bookings"("customerId", "startAt");

-- CreateIndex
CREATE INDEX "bookings_freelancerId_startAt_idx" ON "bookings"("freelancerId", "startAt");

-- CreateIndex
CREATE INDEX "bookings_serviceId_startAt_idx" ON "bookings"("serviceId", "startAt");

-- CreateIndex
CREATE INDEX "bookings_status_startAt_idx" ON "bookings"("status", "startAt");

-- Prevent overlapping active bookings for the same freelancer (DB-level race safety).
ALTER TABLE "bookings"
ADD CONSTRAINT "bookings_no_overlap_active"
EXCLUDE USING gist (
    "freelancerId" WITH =,
    tsrange("startAt", "endAt", '[)') WITH &&
)
WHERE ("status" IN ('REQUESTED', 'ACCEPTED'));

-- AddForeignKey
ALTER TABLE "freelancer_availabilities" ADD CONSTRAINT "freelancer_availabilities_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelancer_weekly_availabilities" ADD CONSTRAINT "freelancer_weekly_availabilities_availabilityId_fkey" FOREIGN KEY ("availabilityId") REFERENCES "freelancer_availabilities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "freelancer_availability_exceptions" ADD CONSTRAINT "freelancer_availability_exceptions_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

