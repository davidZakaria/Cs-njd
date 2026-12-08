import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { buildCallLogReplyAssignments } from "@/lib/notifications/call-log-reply";
import type { UnitTicketReplyRow } from "@/lib/notifications/call-log-reply";
import { prisma, activeTicketWhere } from "@/lib/prisma";

/** Global count of inbound call logs still awaiting a CS reply (no PII returned). */
export async function countCallLogsAwaitingCsReply(): Promise<number> {
  const tickets = await prisma.ticket.findMany({
    where: activeTicketWhere({
      category: "CUSTOMER_SERVICE",
      status: { in: ["PENDING", "ENGINEERING", "LEGAL", "RESOLVED"] },
    }),
    select: {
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
      agent: { select: { id: true, name: true, email: true } },
      createdBy: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });

  const unitTickets = tickets as UnitTicketReplyRow[];
  const byUnit = new Map<string, UnitTicketReplyRow[]>();
  for (const row of unitTickets) {
    const list = byUnit.get(row.unitId) ?? [];
    list.push(row);
    byUnit.set(row.unitId, list);
  }

  let awaiting = 0;
  for (const rows of byUnit.values()) {
    const inboundCalls = rows
      .filter((row) => isCallLogTicketRow({ category: row.category!, notes: row.notes! }))
      .map((row) => ({ id: row.id, createdAt: row.createdAt }));
    if (inboundCalls.length === 0) continue;

    const assignments = buildCallLogReplyAssignments(inboundCalls, rows);
    for (const call of inboundCalls) {
      if (!assignments.has(call.id)) {
        awaiting += 1;
      }
    }
  }

  return awaiting;
}