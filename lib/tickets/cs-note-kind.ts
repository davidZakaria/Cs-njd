import type { TicketCategory, TicketNoteKind } from "@prisma/client";

import { isPersistedCallLogNote } from "@/lib/calls/call-log-notes";
import { normalizeCallLogNotesForStorage } from "@/lib/calls/call-log-notes";

/** Client-only picker value; opens `/requests` instead of creating a ticket. */
export const CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST = "NEW_DEPARTMENT_REQUEST" as const;

export const CS_NOTE_KINDS = [
  "CALL_LOG_REPLY",
  "OUTBOUND_CALL",
  "GENERAL_FOLLOW_UP",
  "HANDOVER_FOLLOW_UP",
  "PAYMENT_REMINDER",
  "CHASE_DEPARTMENT_REQUEST",
] as const satisfies readonly TicketNoteKind[];

export type CsNoteKindUi = (typeof CS_NOTE_KINDS)[number];

export function isCsNoteKind(value: string): value is CsNoteKindUi {
  return (CS_NOTE_KINDS as readonly string[]).includes(value);
}

export function categoryForCsNoteKind(kind: TicketNoteKind): TicketCategory {
  switch (kind) {
    case "OUTBOUND_CALL":
      return "FEEDBACK_HISTORY";
    case "HANDOVER_FOLLOW_UP":
      return "CUSTOMER_SERVICE";
    default:
      return "GENERAL";
  }
}

export function prepareCsNoteBody(kind: TicketNoteKind, notes: string): string {
  const trimmed = notes.trim();
  if (kind === "OUTBOUND_CALL") {
    return normalizeCallLogNotesForStorage(trimmed);
  }
  return trimmed;
}

export function isCallLogTicketRow(input: {
  category: TicketCategory;
  notes: string;
}): boolean {
  return (
    input.category === "FEEDBACK_HISTORY" && isPersistedCallLogNote(input.notes)
  );
}