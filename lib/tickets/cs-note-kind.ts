import type {
  OutboundCallOutcome,
  TicketCategory,
  TicketNoteKind,
} from "@prisma/client";

import { isPersistedCallLogNote } from "@/lib/calls/call-log-notes";
import { normalizeCallLogNotesForStorage } from "@/lib/calls/call-log-notes";

/** Persisted kinds shown in the CS “Add note” picker (excludes call-log reply). */
export const CS_NOTE_KINDS = [
  "OUTBOUND_CALL",
  "GENERAL_FOLLOW_UP",
  "HANDOVER_FOLLOW_UP",
  "PAYMENTS",
  "DEPARTMENT_REQUEST",
] as const satisfies readonly TicketNoteKind[];

export type CsNoteKindPicker = (typeof CS_NOTE_KINDS)[number];

export const OUTBOUND_CALL_OUTCOMES = [
  "ANSWERED",
  "NO_ANSWER",
  "UNREACHABLE",
] as const satisfies readonly OutboundCallOutcome[];

export function isCsNoteKind(value: string): value is TicketNoteKind {
  if (value === "CALL_LOG_REPLY") return true;
  return (CS_NOTE_KINDS as readonly string[]).includes(value);
}

export function isCsPickerNoteKind(value: string): value is CsNoteKindPicker {
  return (CS_NOTE_KINDS as readonly string[]).includes(value);
}

export function isOutboundCallOutcome(
  value: string
): value is OutboundCallOutcome {
  return (OUTBOUND_CALL_OUTCOMES as readonly string[]).includes(value);
}

export function outboundOutcomeWantsRemindMe(
  outcome: OutboundCallOutcome | null | undefined
): boolean {
  return outcome === "NO_ANSWER" || outcome === "UNREACHABLE";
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

export function isCallLogTicketRow(ticket: {
  category: string;
  notes: string;
}): boolean {
  return (
    ticket.category === "FEEDBACK_HISTORY" &&
    isPersistedCallLogNote(ticket.notes)
  );
}