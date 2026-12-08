-- Per-call CS “under review” state
ALTER TABLE "Ticket" ADD COLUMN "underReviewById" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "underReviewAt" TIMESTAMP(3);

ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_underReviewById_fkey" FOREIGN KEY ("underReviewById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Ticket_underReviewById_idx" ON "Ticket"("underReviewById");
CREATE INDEX "Ticket_underReviewAt_idx" ON "Ticket"("underReviewAt");