import type { Role } from "@prisma/client";

export type CallLogReplyKind = "awaiting_cs_reply" | "cs_replied" | "no_agent";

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