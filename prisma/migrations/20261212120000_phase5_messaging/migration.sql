-- Phase 5 (COMM-02/03/04/05): appointment conversations, message attachments,
-- email delivery log, notification preferences. Additive only.
-- - ConversationType gains APPOINTMENT; conversations gain a nullable unique
--   appointmentBookingId (mirrors orderId/bookingId pattern).
-- - MessageType gains ATTACHMENT; messages.content becomes nullable so
--   attachment-only messages are representable (text messages unchanged).
-- - New tables: message_attachments, email_deliveries, notification_preferences.

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN "appointmentBookingId" TEXT;
ALTER TABLE "messages" ALTER COLUMN "content" DROP NOT NULL;

-- Extend the pre-existing context checks (DB-level, not in Prisma schema):
-- conversations_context_check must accept the APPOINTMENT branch, and
-- messages_content_not_empty_check must allow NULL content (attachment-only).
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_context_check",
ADD CONSTRAINT "conversations_context_check" CHECK (
  (("type" = 'ORDER' AND "orderId" IS NOT NULL AND "bookingId" IS NULL AND "appointmentBookingId" IS NULL) OR
   ("type" = 'BOOKING' AND "bookingId" IS NOT NULL AND "orderId" IS NULL AND "appointmentBookingId" IS NULL) OR
   ("type" = 'APPOINTMENT' AND "appointmentBookingId" IS NOT NULL AND "orderId" IS NULL AND "bookingId" IS NULL))
);
ALTER TABLE "messages" DROP CONSTRAINT "messages_content_not_empty_check",
ADD CONSTRAINT "messages_content_not_empty_check" CHECK ("content" IS NULL OR char_length(trim("content")) > 0);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_appointmentBookingId_key" ON "conversations"("appointmentBookingId");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_appointmentBookingId_fkey" FOREIGN KEY ("appointmentBookingId") REFERENCES "appointment_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "message_attachments" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_deliveries" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT,
    "userId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "notificationType" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "errorSummary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "disabledEmailTypes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "message_attachments_messageId_idx" ON "message_attachments"("messageId");
CREATE UNIQUE INDEX "email_deliveries_notificationId_key" ON "email_deliveries"("notificationId");
CREATE INDEX "email_deliveries_userId_createdAt_idx" ON "email_deliveries"("userId", "createdAt");
CREATE INDEX "email_deliveries_provider_status_idx" ON "email_deliveries"("provider", "status");
CREATE UNIQUE INDEX "notification_preferences_userId_key" ON "notification_preferences"("userId");

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
