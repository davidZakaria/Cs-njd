import type { Role } from "@prisma/client";

export type CallLogReplyKind =
  | "awaiting_cs_reply"
  | "under_review"
  | "cs_replied";

export type CallLogReplyInfo = {
  kind: CallLogReplyKind;
  agentName: string | null;
  repliedAt: string | null;
  underReviewByUserId?: string | null;
};

export function roleShowsCallLogReplyStatus(role: Role | string): boolean {
  return (
    role === "SUPER_ADMIN" ||
    role === "MANAGEMENT" ||
    role === "COMMUNITY_MANAGEMENT" ||
    role === "CS_AGENT"
  );
}

/** Unit timeline + inbox: CS, management, community, and super admin see status badges. */
export function roleShowsCallLogReplyOnUnitTimeline(role: Role | string): boolean {
  return (
    role === "CS_AGENT" ||
    role === "MANAGEMENT" ||
    role === "SUPER_ADMIN" ||
    role === "COMMUNITY_MANAGEMENT"
  );
}

export function roleMayUseCallLogCsActions(role: Role | string): boolean {
  return role === "CS_AGENT";
}

export function viewerMayClearCallLogUnderReview(input: {
  viewerId: string;
  viewerRole: Role | string;
  underReviewByUserId: string | null | undefined;
}): boolean {
  if (!input.underReviewByUserId) return false;
  if (input.viewerId === input.underReviewByUserId) return true;
  return input.viewerRole === "MANAGEMENT" || input.viewerRole === "SUPER_ADMIN";
}