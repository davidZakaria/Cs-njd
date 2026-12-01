-- Additive: CS add-note intent, outbound call outcome, optional links.
CREATE TYPE "TicketNoteKind" AS ENUM (
  'CALL_LOG_REPLY',
  'OUTBOUND_CALL',
  'GENERAL_FOLLOW_UP',
  'HANDOVER_FOLLOW_UP',
  'PAYMENTS',
  'DEPARTMENT_REQUEST'
);

CREATE TYPE "OutboundCallOutcome" AS ENUM (
  'ANSWERED',
  'NO_ANSWER',
  'UNREACHABLE'
);

ALTER TABLE "Ticket"
  ADD COLUMN "noteKind" "TicketNoteKind",
  ADD COLUMN "outboundCallOutcome" "OutboundCallOutcome",
  ADD COLUMN "relatedCallTicketId" TEXT,
  ADD COLUMN "linkedUnitRequestId" TEXT;

CREATE INDEX "Ticket_noteKind_idx" ON "Ticket"("noteKind");
CREATE INDEX "Ticket_outboundCallOutcome_idx" ON "Ticket"("outboundCallOutcome");
CREATE INDEX "Ticket_relatedCallTicketId_idx" ON "Ticket"("relatedCallTicketId");
CREATE INDEX "Ticket_linkedUnitRequestId_idx" ON "Ticket"("linkedUnitRequestId");