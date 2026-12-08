export type CallLogUnderReviewTicketState = {
  underReviewById: string | null;
  underReviewAt: Date | null;
  hasCsReply: boolean;
};

export function canMarkCallLogUnderReview(input: {
  ticket: CallLogUnderReviewTicketState;
  actorUserId: string;
}): { ok: true } | { ok: false; reason: string } {
  if (input.ticket.hasCsReply) {
    return { ok: false, reason: "This call already has a CS reply" };
  }
  if (
    input.ticket.underReviewById &&
    input.ticket.underReviewById !== input.actorUserId
  ) {
    return {
      ok: false,
      reason: "Another agent is already reviewing this call",
    };
  }
  if (input.ticket.underReviewById === input.actorUserId) {
    return { ok: false, reason: "You already marked this call under review" };
  }
  return { ok: true };
}

export function canClearCallLogUnderReview(input: {
  ticket: CallLogUnderReviewTicketState;
  actorUserId: string;
  actorRole: string;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.ticket.underReviewById || !input.ticket.underReviewAt) {
    return { ok: false, reason: "This call is not marked under review" };
  }
  const isReviewer = input.ticket.underReviewById === input.actorUserId;
  const isManager =
    input.actorRole === "MANAGEMENT" || input.actorRole === "SUPER_ADMIN";
  if (!isReviewer && !isManager) {
    return {
      ok: false,
      reason: "Only the reviewer or management can clear under review",
    };
  }
  return { ok: true };
}