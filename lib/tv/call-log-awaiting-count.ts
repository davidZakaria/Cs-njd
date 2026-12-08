import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { buildCallLogReplyAssignments } from "@/lib/notifications/call-log-reply";
import type { UnitTicketReplyRow } from "@/lib/notifications/call-log-reply";
import {
  buildCallLogReplyInfo,
  displayAgentName,
  type CallLogUnderReviewState,
} from "@/lib/calls/call-log-status";
import { prisma, activeTicketWhere } from "@/lib/prisma";

/** Under-review columns stored on the call-log ticket itself. */
export type CallLogUnderReviewFields = {
  underReviewById?: string | null;
  underReviewAt?: Date | null;
  underReviewBy?: { name: string | null; email: string | null } | null;
};

export type UnitTicketReplyRowWithUnderReview = UnitTicketReplyRow &
  CallLogUnderReviewFields;

const ticketSelect = {
  id: true,
  unitId: true,
  status: true,
  pendingParty: true,
  category: true,
  noteKind: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  repliesToCallLogId: true,
  underReviewById: true,
  underReviewAt: true,
  underReviewBy: { select: { name: true, email: true } },
  agent: { select: { id: true, name: true, email: true } },
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
} as const;

/**
 * Same under-review mapping the call-log inbox uses (see attachCallLogReplyToItems):
 * a call is "under review" only when the reviewer id, timestamp and reviewer
 * relation are all present.
 */
function toUnderReviewState(
  row: CallLogUnderReviewFields
): CallLogUnderReviewState | null {
  return row.underReviewById && row.underReviewAt && row.underReviewBy
    ? {
        underReviewById: row.underReviewById,
        underReviewAt: row.underReviewAt,
        underReviewByName: displayAgentName(row.underReviewBy),
      }
    : null;
}

function isInboundCallLogRow(row: UnitTicketReplyRow): boolean {
  return (
    !!row.category &&
    row.notes != null &&
    isCallLogTicketRow({ category: row.category, notes: row.notes })
  );
}

/**
 * Global count of inbound call logs still awaiting a CS reply (no PII returned).
 * Mirrors the call-log inbox "awaiting" chip: calls that already have a CS reply
 * and calls marked under review are not counted.
 */
export async function countCallLogsAwaitingCsReply(): Promise<number> {
  const tickets = await prisma.ticket.findMany({
    where: activeTicketWhere({}),
    select: ticketSelect,
  });

  return countAwaitingFromUnitTicketRows(
    tickets as UnitTicketReplyRowWithUnderReview[]
  );
}

export function countAwaitingFromUnitTicketRows(
  unitTickets: UnitTicketReplyRowWithUnderReview[]
): number {
  const byUnit = new Map<string, UnitTicketReplyRowWithUnderReview[]>();
  for (const row of unitTickets) {
    const list = byUnit.get(row.unitId) ?? [];
    list.push(row);
    byUnit.set(row.unitId, list);
  }

  let awaiting = 0;
  for (const rows of byUnit.values()) {
    const inboundCalls = rows
      .filter(isInboundCallLogRow)
      .map((row) => ({ id: row.id, createdAt: row.createdAt }));
    if (inboundCalls.length === 0) continue;

    const assignments = buildCallLogReplyAssignments(inboundCalls, rows);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    for (const call of inboundCalls) {
      const callRow = rowById.get(call.id);
      const info = buildCallLogReplyInfo({
        csReply: assignments.get(call.id) ?? null,
        underReview: callRow ? toUnderReviewState(callRow) : null,
      });
      if (info.kind === "awaiting_cs_reply") {
        awaiting += 1;
      }
    }
  }
  return awaiting;
}
