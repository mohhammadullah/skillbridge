-- Phase 4 (LOC-01): structured service coverage areas + customer location snapshots.
-- Additive only. Legacy Service.locationCity/Country/Notes remain as display/fallback.
-- Backfill: one area per service with a legacy city (city+country only; no coords can be
-- derived from free text, and locationNotes prose is deliberately not parsed).

-- AlterTable (customer location snapshots; coordinates are matched at booking time
-- and deliberately NOT persisted)
ALTER TABLE "bookings" ADD COLUMN "customerCity" TEXT, ADD COLUMN "customerDistrict" TEXT;
ALTER TABLE "appointment_bookings" ADD COLUMN "customerCity" TEXT, ADD COLUMN "customerDistrict" TEXT;

-- CreateTable
CREATE TABLE "service_areas" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT,
    "appointmentServiceId" TEXT,
    "city" TEXT,
    "district" TEXT,
    "division" TEXT,
    "country" TEXT,
    "label" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "radiusKm" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_areas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_areas_serviceId_idx" ON "service_areas"("serviceId");
CREATE INDEX "service_areas_appointmentServiceId_idx" ON "service_areas"("appointmentServiceId");
CREATE INDEX "service_areas_city_idx" ON "service_areas"("city");
CREATE INDEX "service_areas_district_idx" ON "service_areas"("district");
CREATE INDEX "service_areas_latitude_longitude_idx" ON "service_areas"("latitude", "longitude");

-- AddForeignKey
ALTER TABLE "service_areas" ADD CONSTRAINT "service_areas_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_areas" ADD CONSTRAINT "service_areas_appointmentServiceId_fkey" FOREIGN KEY ("appointmentServiceId") REFERENCES "appointment_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill from legacy free-text city (idempotent: skip services that already have areas)
INSERT INTO "service_areas" ("id", "serviceId", "city", "country")
SELECT gen_random_uuid()::text, s."id", TRIM(s."locationCity"), NULLIF(TRIM(s."locationCountry"), '')
FROM "services" s
WHERE s."locationCity" IS NOT NULL AND TRIM(s."locationCity") <> ''
  AND NOT EXISTS (SELECT 1 FROM "service_areas" a WHERE a."serviceId" = s."id");
