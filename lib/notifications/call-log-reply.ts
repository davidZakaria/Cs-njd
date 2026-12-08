import type {
  PendingParty,
  Role,
  TicketCategory,
  TicketNoteKind,
  TicketStatus,
} from "@prisma/client";

import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { parseCallLogTicketId } from "@/lib/notifications/call-log-dedupe";
import {
  roleShowsCallLogReplyStatus,
  type CallLogReplyInfo,
} from "@/lib/notifications/call-log-reply-types";
import {
  buildCallLogReplyInfo,
  displayAgentName,
} from "@/lib/calls/call-log-status";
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
  repliesToCallLogId?: string | null;
  category?: TicketCategory;
  noteKind?: TicketNoteKind | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: {
    id: string;
    name: string | null;
    email: string | null;
    role: Role;
  } | null;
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
  best: { agentName: string; repliedAt: Date },
  candidate: { agentName: string; repliedAt: Date }
): { agentName: string; repliedAt: Date } {
  if (candidate.repliedAt.getTime() < best.repliedAt.getTime()) {
    return candidate;
  }
  return best;
}

function isInboundCallLogRow(row: UnitTicketReplyRow): boolean {
  if (!row.category || row.notes == null) return false;
  return isCallLogTicketRow({ category: row.category, notes: row.notes });
}

type LegacyReplyEvent = {
  at: number;
  agentName: string;
  repliedAt: Date;
};

/**
 * Assigns CS-replied status per inbound call on a unit.
 *
 * - Explicit: tickets with `repliesToCallLogId` mark only that call (Reply dialog).
 * - Legacy (pre-link data): each qualifying ticket create/update consumes at most one
 *   still-awaiting call — the latest inbound call logged strictly before that event.
 */
export function buildCallLogReplyAssignments(
  callTickets: Array<{ id: string; createdAt: Date }>,
  unitTickets: UnitTicketReplyRow[]
): Map<string, { agentName: string; repliedAt: Date }> {
  const callIdSet = new Set(callTickets.map((call) => call.id));
  const callsSorted = [...callTickets].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
  );
  const assignments = new Map<string, { agentName: string; repliedAt: Date }>();

  for (const row of unitTickets) {
    const targetId = row.repliesToCallLogId;
    if (!targetId || !callIdSet.has(targetId)) continue;
    const author = row.createdBy;
    if (!author || !isQualifyingReplyAuthor(author.role)) continue;
    const candidate = {
      agentName: displayName(author),
      repliedAt: row.createdAt,
    };
    const existing = assignments.get(targetId);
    assignments.set(
      targetId,
      existing ? considerCandidate(existing, candidate) : candidate
    );
  }

  const legacyEvents: LegacyReplyEvent[] = [];
  const earliestCallAt =
    callsSorted.length > 0 ? callsSorted[0]!.createdAt.getTime() : Infinity;

  for (const row of unitTickets) {
    if (row.repliesToCallLogId) continue;
    if (callIdSet.has(row.id)) continue;
    const author = row.createdBy;
    if (!author || !isQualifyingReplyAuthor(author.role)) continue;

    if (row.createdAt.getTime() > earliestCallAt) {
      legacyEvents.push({
        at: row.createdAt.getTime(),
        agentName: displayName(author),
        repliedAt: row.createdAt,
      });
      continue;
    }

    if (!OPEN_STATUSES.includes(row.status)) continue;
    if (!isPendingPartyAwayFromCs(row.pendingParty)) continue;
    if (row.updatedAt.getTime() <= earliestCallAt) continue;
    if (row.updatedAt.getTime() <= row.createdAt.getTime()) continue;

    legacyEvents.push({
      at: row.updatedAt.getTime(),
      agentName: displayName(author),
      repliedAt: row.updatedAt,
    });
  }

  legacyEvents.sort((a, b) => a.at - b.at || a.repliedAt.getTime() - b.repliedAt.getTime());

  const awaitingCallIds = new Set(
    callsSorted
      .filter((call) => !assignments.has(call.id))
      .map((call) => call.id)
  );

  for (const event of legacyEvents) {
    let targetCall: { id: string; createdAt: Date } | null = null;
    for (const call of callsSorted) {
      if (!awaitingCallIds.has(call.id)) continue;
      if (call.createdAt.getTime() < event.at) {
        targetCall = call;
      }
    }
    if (!targetCall) continue;

    const existing = assignments.get(targetCall.id);
    const next = {
      agentName: event.agentName,
      repliedAt: event.repliedAt,
    };
    assignments.set(
      targetCall.id,
      existing ? considerCandidate(existing, next) : next
    );
    awaitingCallIds.delete(targetCall.id);
  }

  return assignments;
}

export function findReplyForCallOnUnit(
  callTicketId: string,
  _callAt: number,
  unitTickets: UnitTicketReplyRow[]
): { agentName: string; repliedAt: Date } | null {
  const callTickets = unitTickets
    .filter(isInboundCallLogRow)
    .map((row) => ({ id: row.id, createdAt: row.createdAt }));

  if (!callTickets.some((call) => call.id === callTicketId)) {
    const fallbackCall = unitTickets.find((row) => row.id === callTicketId);
    if (fallbackCall) {
      callTickets.push({
        id: fallbackCall.id,
        createdAt: fallbackCall.createdAt,
      });
    }
  }

  const assignments = buildCallLogReplyAssignments(callTickets, unitTickets);
  return assignments.get(callTicketId) ?? null;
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
      underReviewById: true,
      underReviewAt: true,
      underReviewBy: {
        select: { id: true, name: true, email: true },
      },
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
            category: true,
            noteKind: true,
            notes: true,
            createdAt: true,
            updatedAt: true,
            agent: { select: { id: true, name: true, email: true } },
            repliesToCallLogId: true,
            createdBy: {
              select: { id: true, name: true, email: true, role: true },
            },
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
      info = buildCallLogReplyInfo({ csReply: null, underReview: null });
    } else {
      const rows = ticketsByUnit.get(call.unitId) ?? [];
      const inboundCalls = rows
        .filter(isInboundCallLogRow)
        .map((row) => ({ id: row.id, createdAt: row.createdAt }));
      const assignments = buildCallLogReplyAssignments(inboundCalls, rows);
      const reply = assignments.get(call.id) ?? null;

      const underReview =
        call.underReviewById && call.underReviewAt && call.underReviewBy
          ? {
              underReviewById: call.underReviewById,
              underReviewAt: call.underReviewAt,
              underReviewByName: displayAgentName(call.underReviewBy),
            }
          : null;

      info = buildCallLogReplyInfo({
        csReply: reply,
        underReview,
      });
      if (info.kind === "awaiting_cs_reply" && unitAgentId) {
        info = { ...info, agentName };
      }
    }

    for (const inboxId of inboxIds) {
      result.set(inboxId, info);
    }
  }

  return result;
}