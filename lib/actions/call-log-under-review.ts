"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { actionFail, actionOk, type ActionResult } from "@/lib/actions/result";
import { isCsAgentRole } from "@/lib/auth/unit-roles";
import {
  canClearCallLogUnderReview,
  canMarkCallLogUnderReview,
} from "@/lib/calls/call-log-under-review-policy";
import { findReplyForCallOnUnit } from "@/lib/notifications/call-log-reply";
import type { UnitTicketReplyRow } from "@/lib/notifications/call-log-reply";
import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { basePrisma, prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/prisma/record-audit-log";
import { auditContext } from "@/lib/prisma/audit-context";

const ticketIdSchema = z.object({
  ticketId: z.string().min(1),
});

const ticketSelectForReply = {
  id: true,
  unitId: true,
  status: true,
  pendingParty: true,
  repliesToCallLogId: true,
  category: true,
  noteKind: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  agent: { select: { id: true, name: true, email: true } },
} as const;

async function loadCallWithReplyState(ticketId: string) {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, deletedAt: null },
    select: {
      id: true,
      unitId: true,
      category: true,
      notes: true,
      createdAt: true,
      underReviewById: true,
      underReviewAt: true,
    },
  });
  if (!ticket || !isCallLogTicketRow(ticket)) return null;

  const unitTickets = await prisma.ticket.findMany({
    where: { unitId: ticket.unitId, deletedAt: null },
    select: ticketSelectForReply,
  });

  const reply = findReplyForCallOnUnit(
    ticket.id,
    ticket.createdAt.getTime(),
    unitTickets as UnitTicketReplyRow[]
  );

  return {
    ticket,
    hasCsReply: reply != null,
  };
}

export async function setCallLogUnderReviewAction(
  input: z.input<typeof ticketIdSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");
  if (!isCsAgentRole(session.user.role)) {
    return actionFail("Only CS agents can mark calls under review");
  }

  const parsed = ticketIdSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const loaded = await loadCallWithReplyState(parsed.data.ticketId);
  if (!loaded) return actionFail("Call log not found");

  const gate = canMarkCallLogUnderReview({
    ticket: {
      underReviewById: loaded.ticket.underReviewById,
      underReviewAt: loaded.ticket.underReviewAt,
      hasCsReply: loaded.hasCsReply,
    },
    actorUserId: session.user.id,
  });
  if (!gate.ok) return actionFail(gate.reason);

  const now = new Date();
  const oldUnderReviewById = loaded.ticket.underReviewById;
  const oldUnderReviewAt =
    loaded.ticket.underReviewAt?.toISOString() ?? null;

  await prisma.ticket.update({
    where: { id: loaded.ticket.id },
    data: {
      underReviewById: session.user.id,
      underReviewAt: now,
    },
  });

  const ctx = auditContext.getStore() ?? {
    userId: session.user.id,
    ipAddress: undefined,
  };
  await recordAuditLog(basePrisma, ctx, {
    model: "Ticket",
    action: "UPDATE",
    recordId: loaded.ticket.id,
    oldData: {
      underReviewById: oldUnderReviewById,
      underReviewAt: oldUnderReviewAt,
    },
    newData: {
      underReviewById: session.user.id,
      underReviewAt: now.toISOString(),
      action: "call_log_under_review",
    },
  });

  revalidatePath(`/units/${loaded.ticket.unitId}`);
  revalidatePath("/notifications");
  return actionOk();
}

export async function clearCallLogUnderReviewAction(
  input: z.input<typeof ticketIdSchema>
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user) return actionFail("Unauthorized");

  const parsed = ticketIdSchema.safeParse(input);
  if (!parsed.success) return actionFail("Invalid input");

  const loaded = await loadCallWithReplyState(parsed.data.ticketId);
  if (!loaded) return actionFail("Call log not found");

  const gate = canClearCallLogUnderReview({
    ticket: {
      underReviewById: loaded.ticket.underReviewById,
      underReviewAt: loaded.ticket.underReviewAt,
      hasCsReply: loaded.hasCsReply,
    },
    actorUserId: session.user.id,
    actorRole: session.user.role,
  });
  if (!gate.ok) return actionFail(gate.reason);

  const oldUnderReviewById = loaded.ticket.underReviewById;
  const oldUnderReviewAt = loaded.ticket.underReviewAt!.toISOString();

  await prisma.ticket.update({
    where: { id: loaded.ticket.id },
    data: {
      underReviewById: null,
      underReviewAt: null,
    },
  });

  const ctx = auditContext.getStore() ?? {
    userId: session.user.id,
    ipAddress: undefined,
  };
  await recordAuditLog(basePrisma, ctx, {
    model: "Ticket",
    action: "UPDATE",
    recordId: loaded.ticket.id,
    oldData: {
      underReviewById: oldUnderReviewById,
      underReviewAt: oldUnderReviewAt,
    },
    newData: {
      underReviewById: null,
      underReviewAt: null,
      action: "call_log_under_review_cleared",
    },
  });

  revalidatePath(`/units/${loaded.ticket.unitId}`);
  revalidatePath("/notifications");
  return actionOk();
}