import type { PendingParty, Role, TicketStatus } from "@prisma/client";

import { parseCallLogTicketId } from "@/lib/notifications/call-log-dedupe";
import {
  roleShowsCallLogReplyStatus,
  type CallLogReplyInfo,
} from "@/lib/notifications/call-log-reply-types";
import { basePrisma } from "@/lib/prisma";

export type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
export { roleShowsCallLogReplyStatus };

type InboxRow = {
  id: string;
  dedupeKey: string | null;
};

const OPEN_STATUSES: TicketStatus[] = ["PENDING", "ENGINEERING", "LEGAL"];

function isQualifyingReplyAuthor(role: Role): boolean {
  return (
    role === "MANAGEMENT" ||
    role === "SUPER_ADMIN" ||
    role === "CS_AGENT"
  );
}

export type UnitTicketReplyRow = {
  id: string;
  unitId: string;
  status: TicketStatus;
  pendingParty: PendingParty | null;
  relatedCallTicketId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: { id: string; name: string | null; email: string | null; role: Role } | null;
  agent?: { id: string; name: string | null; email: string | null } | null;
};

type UnitTicketRow = UnitTicketReplyRow;

function displayName(user: {
  name: string | null;
  email: string | null;
}): string {
  return user.name?.trim() || user.email?.trim() || "CS Agent";
}

function isPendingPartyAwayFromCs(pendingParty: PendingParty | null): boolean {
  const party = pendingParty ?? "NONE";
  return party !== "CUSTOMER_SERVICE";
}

function considerCandidate(
  best: { agentName: string; repliedAt: Date } | null,
  candidate: { agentName: string; repliedAt: Date }
): { agentName: string; repliedAt: Date } | null {
  if (!best || candidate.repliedAt.getTime() < best.repliedAt.getTime()) {
    return candidate;
  }
  return best;
}

export function findReplyForCallOnUnit(
  callTicketId: string,
  callAt: number,
  unitTickets: UnitTicketReplyRow[]
): { agentName: string; repliedAt: Date } | null {
  let best: { agentName: string; repliedAt: Date } | null = null;

  for (const row of unitTickets) {
    if (row.relatedCallTicketId === callTicketId) {
      const author = row.createdBy;
      if (author && isQualifyingReplyAuthor(author.role)) {
        best = considerCandidate(best, {
          agentName: displayName(author),
          repliedAt: row.createdAt,
        });
      }
    }

    if (row.id !== callTicketId && row.createdAt.getTime() > callAt) {
      const author = row.createdBy;
      if (author && isQualifyingReplyAuthor(author.role)) {
        best = considerCandidate(best, {
          agentName: displayName(author),
          repliedAt: row.createdAt,
        });
      }
    }
  }

  for (const row of unitTickets) {
    if (!OPEN_STATUSES.includes(row.status)) continue;
    if (!isPendingPartyAwayFromCs(row.pendingParty)) continue;
    if (row.updatedAt.getTime() <= callAt) continue;

    const author = row.createdBy;
    if (!author || !isQualifyingReplyAuthor(author.role)) continue;

    best = considerCandidate(best, {
      agentName: displayName(author),
      repliedAt: row.updatedAt,
    });
  }

  return best;
}

export async function attachCallLogReplyToItems(
  items: InboxRow[],
  viewerRole: Role
): Promise<Map<string, CallLogReplyInfo>> {
  const result = new Map<string, CallLogReplyInfo>();
  if (!roleShowsCallLogReplyStatus(viewerRole)) {
    return result;
  }

  const ticketIds: string[] = [];
  const itemIdsByTicket = new Map<string, string[]>();

  for (const item of items) {
    const ticketId = parseCallLogTicketId(item.dedupeKey);
    if (!ticketId) continue;
    ticketIds.push(ticketId);
    const list = itemIdsByTicket.get(ticketId) ?? [];
    list.push(item.id);
    itemIdsByTicket.set(ticketId, list);
  }

  if (ticketIds.length === 0) return result;

  const callTickets = await basePrisma.ticket.findMany({
    where: { id: { in: ticketIds } },
    select: {
      id: true,
      unitId: true,
      createdAt: true,
      unit: {
        select: {
          agentId: true,
          agent: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  const unitIds = [...new Set(callTickets.map((t) => t.unitId))];

  const unitTickets =
    unitIds.length > 0
      ? await basePrisma.ticket.findMany({
    where: { unitId: { in: unitIds }, deletedAt: null },
    select: {
      id: true,
      unitId: true,
      status: true,
      pendingParty: true,
      createdAt: true,
      updatedAt: true,
      agent: { select: { id: true, name: true, email: true } },
      relatedCallTicketId: true,
      createdBy: { select: { id: true, name: true, email: true, role: true } },
    },
  })
      : [];

  const ticketsByUnit = new Map<string, UnitTicketRow[]>();
  for (const row of unitTickets) {
    const list = ticketsByUnit.get(row.unitId) ?? [];
    list.push(row as UnitTicketRow);
    ticketsByUnit.set(row.unitId, list);
  }

  const callById = new Map(callTickets.map((t) => [t.id, t]));

  for (const ticketId of ticketIds) {
    const call = callById.get(ticketId);
    const inboxIds = itemIdsByTicket.get(ticketId) ?? [];
    const unitAgentId = call?.unit.agentId ?? null;
    const agentName =
      call?.unit.agent?.name?.trim() ||
      call?.unit.agent?.email?.trim() ||
      null;

    let info: CallLogReplyInfo;
    if (!call) {
      info = { kind: "awaiting_cs_reply", agentName, repliedAt: null };
    } else {
      const rows = ticketsByUnit.get(call.unitId) ?? [];
      const reply = findReplyForCallOnUnit(
        call.id,
        call.createdAt.getTime(),
        rows
      );

      if (reply) {
        info = {
          kind: "cs_replied",
          agentName: reply.agentName,
          repliedAt: reply.repliedAt.toISOString(),
        };
      } else {
        info = {
          kind: "awaiting_cs_reply",
          agentName: unitAgentId ? agentName : null,
          repliedAt: null,
        };
      }
    }

    for (const inboxId of inboxIds) {
      result.set(inboxId, info);
    }
  }

  return result;
}