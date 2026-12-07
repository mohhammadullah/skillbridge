-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_BOOKED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_CONFIRMED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_RESCHEDULE_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_RESCHEDULE_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_COMPLETED';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT_NO_SHOW';
