"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { actionFail, actionOk, type ActionResult } from "@/lib/actions/result";
import { isCsAgentRole } from "@/lib/auth/unit-roles";
import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { basePrisma, prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/prisma/record-audit-log";
import { auditContext } from "@/lib/prisma/audit-context";

const ticketIdSchema = z.object({
  ticketId: z.string().min(1),
});

function managerMayClearUnderReview(role: string): boolean {
  return role === "MANAGEMENT" || role === "SUPER_ADMIN";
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

  const ticket = await prisma.ticket.findFirst({
    where: { id: parsed.data.ticketId, deletedAt: null },
    select: { id: true, unitId: true, category: true, notes: true },
  });
  if (!ticket || !isCallLogTicketRow(ticket)) {
    return actionFail("Call log not found");
  }

  const now = new Date();
  await prisma.ticket.update({
    where: { id: ticket.id },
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
    recordId: ticket.id,
    oldData: { underReviewById: null, underReviewAt: null },
    newData: {
      underReviewById: session.user.id,
      underReviewAt: now.toISOString(),
      action: "call_log_under_review",
    },
  });

  revalidatePath(`/units/${ticket.unitId}`);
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

  const ticket = await prisma.ticket.findFirst({
    where: { id: parsed.data.ticketId, deletedAt: null },
    select: {
      id: true,
      unitId: true,
      category: true,
      notes: true,
      underReviewById: true,
      underReviewAt: true,
    },
  });
  if (!ticket || !isCallLogTicketRow(ticket)) {
    return actionFail("Call log not found");
  }
  if (!ticket.underReviewById || !ticket.underReviewAt) {
    return actionFail("This call is not marked under review");
  }

  const isReviewer = ticket.underReviewById === session.user.id;
  if (!isReviewer && !managerMayClearUnderReview(session.user.role)) {
    return actionFail("Only the reviewer or management can clear under review");
  }

  await prisma.ticket.update({
    where: { id: ticket.id },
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
    recordId: ticket.id,
    oldData: {
      underReviewById: ticket.underReviewById,
      underReviewAt: ticket.underReviewAt.toISOString(),
    },
    newData: {
      underReviewById: null,
      underReviewAt: null,
      action: "call_log_under_review_cleared",
    },
  });

  revalidatePath(`/units/${ticket.unitId}`);
  revalidatePath("/notifications");
  return actionOk();
}