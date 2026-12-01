import { describe, expect, it } from "vitest";

import {
  roleShowsCallLogReplyOnUnitTimeline,
  roleShowsCallLogReplyStatus,
} from "@/lib/notifications/call-log-reply-types";

describe("roleShowsCallLogReplyStatus", () => {
  it("includes community management for read-only inbox/timeline badges", () => {
    expect(roleShowsCallLogReplyStatus("COMMUNITY_MANAGEMENT")).toBe(true);
  });

  it("includes management roles but not CS in inbox", () => {
    expect(roleShowsCallLogReplyStatus("CS_AGENT")).toBe(false);
    expect(roleShowsCallLogReplyStatus("MANAGEMENT")).toBe(true);
    expect(roleShowsCallLogReplyStatus("SUPER_ADMIN")).toBe(true);
  });
});

describe("roleShowsCallLogReplyOnUnitTimeline", () => {
  it("includes community and CS agents", () => {
    expect(roleShowsCallLogReplyOnUnitTimeline("COMMUNITY_MANAGEMENT")).toBe(
      true
    );
    expect(roleShowsCallLogReplyOnUnitTimeline("CS_AGENT")).toBe(true);
  });

  it("excludes operations", () => {
    expect(roleShowsCallLogReplyOnUnitTimeline("OPERATIONS")).toBe(false);
  });
});