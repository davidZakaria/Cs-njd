-- Additive: CS add-note intent and optional links (call log / unit request).
CREATE TYPE "TicketNoteKind" AS ENUM (
  'CALL_LOG_REPLY',
  'OUTBOUND_CALL',
  'GENERAL_FOLLOW_UP',
  'HANDOVER_FOLLOW_UP',
  'PAYMENT_REMINDER',
  'CHASE_DEPARTMENT_REQUEST'
);

ALTER TABLE "Ticket"
  ADD COLUMN "noteKind" "TicketNoteKind",
  ADD COLUMN "relatedCallTicketId" TEXT,
  ADD COLUMN "linkedUnitRequestId" TEXT;

CREATE INDEX "Ticket_noteKind_idx" ON "Ticket"("noteKind");
CREATE INDEX "Ticket_relatedCallTicketId_idx" ON "Ticket"("relatedCallTicketId");
CREATE INDEX "Ticket_linkedUnitRequestId_idx" ON "Ticket"("linkedUnitRequestId");