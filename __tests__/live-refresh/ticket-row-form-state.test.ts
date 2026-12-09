import { describe, expect, it } from "vitest";

import { shouldResetRowFormForTicket } from "@/lib/cases/ticket-row-form-state";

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
