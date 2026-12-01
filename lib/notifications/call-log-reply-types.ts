import type { Role } from "@prisma/client";

export type CallLogReplyKind = "awaiting_cs_reply" | "cs_replied";

export type CallLogReplyInfo = {
  kind: CallLogReplyKind;
  agentName: string | null;
  repliedAt: string | null;
};

export function roleShowsCallLogReplyStatus(role: Role | string): boolean {
  return (
    role === "SUPER_ADMIN" ||
    role === "MANAGEMENT" ||
    role === "COMMUNITY_MANAGEMENT"
  );
}

/** Unit timeline: inbox roles plus CS agents (Reply button is CS-only). */
export function roleShowsCallLogReplyOnUnitTimeline(role: Role | string): boolean {
  return roleShowsCallLogReplyStatus(role) || role === "CS_AGENT";
}