import { describe, expect, it } from "vitest";

import { CALL_LOG_NOTE_MARKER } from "@/lib/calls/call-log-notes";
import {
  categoryForCsNoteKind,
  isCallLogTicketRow,
  prepareCsNoteBody,
} from "@/lib/tickets/cs-note-kind";

describe("cs note kind mapping", () => {
  it("maps outbound calls to feedback history with marker", () => {
    expect(categoryForCsNoteKind("OUTBOUND_CALL")).toBe("FEEDBACK_HISTORY");
    const body = prepareCsNoteBody("OUTBOUND_CALL", "Called client");
    expect(body).toContain(CALL_LOG_NOTE_MARKER);
  });

  it("maps handover follow-up to customer service category", () => {
    expect(categoryForCsNoteKind("HANDOVER_FOLLOW_UP")).toBe("CUSTOMER_SERVICE");
  });

  it("detects call log rows", () => {
    expect(
      isCallLogTicketRow({
        category: "FEEDBACK_HISTORY",
        notes: `${CALL_LOG_NOTE_MARKER}test`,
      })
    ).toBe(true);
    expect(
      isCallLogTicketRow({
        category: "GENERAL",
        notes: "plain",
      })
    ).toBe(false);
  });
});