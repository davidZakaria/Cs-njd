import { describe, expect, it } from "vitest";

import { ticketStatusTone } from "@/lib/ui/status-tone";

describe("ticketStatusTone", () => {
  it("maps each case status to one consistent tone", () => {
    expect(ticketStatusTone("PENDING")).toBe("warning");
    expect(ticketStatusTone("ENGINEERING")).toBe("info");
    expect(ticketStatusTone("LEGAL")).toBe("legal");
    expect(ticketStatusTone("RESOLVED")).toBe("success");
  });

  it("falls back to neutral for unknown values", () => {
    expect(ticketStatusTone("SOMETHING_ELSE")).toBe("neutral");
    expect(ticketStatusTone("")).toBe("neutral");
  });
});
