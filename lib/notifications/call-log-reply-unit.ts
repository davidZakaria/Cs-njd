import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import {
  buildCallLogReplyInfo,
  type CallLogUnderReviewState,
} from "@/lib/calls/call-log-status";

import {
  buildCallLogReplyAssignments,
  type UnitTicketReplyRow,
} from "@/lib/notifications/call-log-reply";

export function computeCallLogReplyMapForUnit(
  callTickets: Array<{
    id: string;
    createdAt: Date;
    underReview?: CallLogUnderReviewState | null;
  }>,
  unitTickets: UnitTicketReplyRow[]
): Map<string, CallLogReplyInfo> {
  const assignments = buildCallLogReplyAssignments(callTickets, unitTickets);
  const map = new Map<string, CallLogReplyInfo>();

  for (const call of callTickets) {
    const reply = assignments.get(call.id) ?? null;
    map.set(
      call.id,
      buildCallLogReplyInfo({
        csReply: reply,
        underReview: call.underReview ?? null,
      })
    );
  }

  return map;
}