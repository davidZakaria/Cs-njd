import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";

import {
  buildCallLogReplyAssignments,
  type UnitTicketReplyRow,
} from "@/lib/notifications/call-log-reply";

export function computeCallLogReplyMapForUnit(
  callTickets: Array<{ id: string; createdAt: Date }>,
  unitTickets: UnitTicketReplyRow[]
): Map<string, CallLogReplyInfo> {
  const assignments = buildCallLogReplyAssignments(callTickets, unitTickets);
  const map = new Map<string, CallLogReplyInfo>();

  for (const call of callTickets) {
    const reply = assignments.get(call.id);
    if (reply) {
      map.set(call.id, {
        kind: "cs_replied",
        agentName: reply.agentName,
        repliedAt: reply.repliedAt.toISOString(),
      });
    } else {
      map.set(call.id, {
        kind: "awaiting_cs_reply",
        agentName: null,
        repliedAt: null,
      });
    }
  }

  return map;
}