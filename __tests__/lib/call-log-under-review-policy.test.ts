import { describe, expect, it } from "vitest";

import {
  canClearCallLogUnderReview,
  canMarkCallLogUnderReview,
} from "@/lib/calls/call-log-under-review-policy";

describe("call log under review policy", () => {
  const openTicket = {
    underReviewById: null,
    underReviewAt: null,
    hasCsReply: false,
  };

  it("blocks marking when CS already replied", () => {
    expect(
      canMarkCallLogUnderReview({
        ticket: { ...openTicket, hasCsReply: true },
        actorUserId: "cs-1",
      }).ok
    ).toBe(false);
  });

  it("blocks a different CS agent from taking over an active review", () => {
    expect(
      canMarkCallLogUnderReview({
        ticket: {
          ...openTicket,
          underReviewById: "cs-1",
          underReviewAt: new Date(),
        },
        actorUserId: "cs-2",
      }).ok
    ).toBe(false);
  });

  it("allows clear only for reviewer or management", () => {
    const underReview = {
      underReviewById: "cs-1",
      underReviewAt: new Date(),
      hasCsReply: false,
    };
    expect(
      canClearCallLogUnderReview({
        ticket: underReview,
        actorUserId: "cs-1",
        actorRole: "CS_AGENT",
      }).ok
    ).toBe(true);
    expect(
      canClearCallLogUnderReview({
        ticket: underReview,
        actorUserId: "cs-2",
        actorRole: "CS_AGENT",
      }).ok
    ).toBe(false);
    expect(
      canClearCallLogUnderReview({
        ticket: underReview,
        actorUserId: "mgr",
        actorRole: "MANAGEMENT",
      }).ok
    ).toBe(true);
  });
});