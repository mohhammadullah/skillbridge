-- Phase 5 (COMM-02/03): enum extensions in their own migration/transaction.
-- PostgreSQL forbids USING a newly added enum value (e.g. in a CHECK
-- constraint in 20261212120000) within the same transaction that adds it.

-- AlterEnum
ALTER TYPE "ConversationType" ADD VALUE 'APPOINTMENT';

-- AlterEnum
ALTER TYPE "MessageType" ADD VALUE 'ATTACHMENT';
