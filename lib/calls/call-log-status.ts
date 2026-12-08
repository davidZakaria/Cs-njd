import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";

export type CallLogUnderReviewState = {
  underReviewById: string | null;
  underReviewAt: Date | null;
  underReviewByName: string | null;
};

export function displayAgentName(user: {
  name: string | null;
  email: string | null;
}): string {
  return user.name?.trim() || user.email?.trim() || "CS Agent";
}

export function buildCallLogReplyInfo(input: {
  csReply: { agentName: string; repliedAt: Date } | null;
  underReview: CallLogUnderReviewState | null;
}): CallLogReplyInfo {
  if (input.csReply) {
    return {
      kind: "cs_replied",
      agentName: input.csReply.agentName,
      repliedAt: input.csReply.repliedAt.toISOString(),
      underReviewByUserId: null,
    };
  }

  if (
    input.underReview?.underReviewById &&
    input.underReview.underReviewAt &&
    input.underReview.underReviewByName
  ) {
    return {
      kind: "under_review",
      agentName: input.underReview.underReviewByName,
      repliedAt: input.underReview.underReviewAt.toISOString(),
      underReviewByUserId: input.underReview.underReviewById,
    };
  }

  return {
    kind: "awaiting_cs_reply",
    agentName: null,
    repliedAt: null,
    underReviewByUserId: null,
  };
}