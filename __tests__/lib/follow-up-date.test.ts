import { describe, expect, it } from "vitest";

import {
  isFollowUpDateInPast,
  parseFollowUpCalendarDay,
} from "@/lib/tickets/follow-up-date";

describe("follow-up date validation", () => {
  it("rejects calendar days before today", () => {
    expect(isFollowUpDateInPast("1999-01-01")).toBe(true);
    expect(isFollowUpDateInPast("")).toBe(false);
  });

  it("parses noon UTC", () => {
    const d = parseFollowUpCalendarDay("2030-06-15");
    expect(d?.toISOString()).toContain("2030-06-15T12:00:00.000Z");
  });
});