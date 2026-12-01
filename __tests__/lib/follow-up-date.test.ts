import { describe, expect, it } from "vitest";

import {
  followUpDateToInputValue,
  parseFollowUpCalendarDay,
} from "@/lib/tickets/follow-up-date";

describe("follow-up calendar day", () => {
  it("round-trips yyyy-MM-dd via UTC noon", () => {
    const parsed = parseFollowUpCalendarDay("2026-06-15");
    expect(parsed).not.toBeNull();
    expect(followUpDateToInputValue(parsed)).toBe("2026-06-15");
  });

  it("rejects invalid input", () => {
    expect(parseFollowUpCalendarDay("")).toBeNull();
    expect(parseFollowUpCalendarDay("15/06/2026")).toBeNull();
  });
});