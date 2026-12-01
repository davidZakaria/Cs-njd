-- Explicit link from a CS reply note to the inbound call log it answers.
ALTER TABLE "Ticket" RENAME COLUMN "relatedCallTicketId" TO "repliesToCallLogId";

DROP INDEX IF EXISTS "Ticket_relatedCallTicketId_idx";
CREATE INDEX "Ticket_repliesToCallLogId_idx" ON "Ticket"("repliesToCallLogId");