import { describe, expect, it } from "vitest";

import { shouldResetRowFormForTicket } from "@/lib/cases/ticket-row-form-state";
import {
  clearRowServerDriftForTests,
  hasRowServerDrift,
  setRowServerDrift,
} from "@/lib/live-refresh/row-server-drift";
import { createDirtyTracker, isUserBusy } from "@/lib/live-refresh/live-refresh";

describe("ticket row form state", () => {
  it("resets only when the ticket id changes, not on server status refresh", () => {
    expect(shouldResetRowFormForTicket("t1", null)).toBe(true);
    expect(shouldResetRowFormForTicket("t1", "t1")).toBe(false);
    expect(shouldResetRowFormForTicket("t2", "t1")).toBe(true);
  });

  it("keeps unsaved local status when the server prop is unchanged across rerender", () => {
    let local = "PENDING";
    const ticketId = "ticket-1";
    local = "LEGAL";
    if (shouldResetRowFormForTicket(ticketId, ticketId)) {
      local = "PENDING";
    }
    expect(local).toBe("LEGAL");
  });
});

describe("row server drift", () => {
  it("blocks live refresh while a row edit differs from the server", () => {
    clearRowServerDriftForTests();
    setRowServerDrift("ticket:t1:status", true);
    expect(hasRowServerDrift()).toBe(true);
    expect(
      isUserBusy(
        { activeElement: null, querySelector: () => null, querySelectorAll: () => [] },
        createDirtyTracker(),
        1
      )
    ).toBe(true);
    clearRowServerDriftForTests();
  });
});
