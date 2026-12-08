import { describe, expect, it } from "vitest";

import {
  roleShowsCallLogReplyOnUnitTimeline,
  roleShowsCallLogReplyStatus,
  viewerMayClearCallLogUnderReview,
} from "@/lib/notifications/call-log-reply-types";

describe("roleShowsCallLogReplyStatus", () => {
  it("includes community management and CS agents for badges", () => {
    expect(roleShowsCallLogReplyStatus("COMMUNITY_MANAGEMENT")).toBe(true);
    expect(roleShowsCallLogReplyStatus("CS_AGENT")).toBe(true);
  });

  it("includes management roles", () => {
    expect(roleShowsCallLogReplyStatus("MANAGEMENT")).toBe(true);
    expect(roleShowsCallLogReplyStatus("SUPER_ADMIN")).toBe(true);
  });
});

describe("roleShowsCallLogReplyOnUnitTimeline", () => {
  it("includes CS, management, community, and super admin", () => {
    expect(roleShowsCallLogReplyOnUnitTimeline("CS_AGENT")).toBe(true);
    expect(roleShowsCallLogReplyOnUnitTimeline("MANAGEMENT")).toBe(true);
    expect(roleShowsCallLogReplyOnUnitTimeline("SUPER_ADMIN")).toBe(true);
    expect(roleShowsCallLogReplyOnUnitTimeline("COMMUNITY_MANAGEMENT")).toBe(
      true
    );
  });

  it("excludes operations", () => {
    expect(roleShowsCallLogReplyOnUnitTimeline("OPERATIONS")).toBe(false);
  });
});

describe("viewerMayClearCallLogUnderReview", () => {
  it("allows reviewer and management", () => {
    expect(
      viewerMayClearCallLogUnderReview({
        viewerId: "u1",
        viewerRole: "CS_AGENT",
        underReviewByUserId: "u1",
      })
    ).toBe(true);
    expect(
      viewerMayClearCallLogUnderReview({
        viewerId: "u2",
        viewerRole: "MANAGEMENT",
        underReviewByUserId: "u1",
      })
    ).toBe(true);
    expect(
      viewerMayClearCallLogUnderReview({
        viewerId: "u2",
        viewerRole: "CS_AGENT",
        underReviewByUserId: "u1",
      })
    ).toBe(false);
  });
});