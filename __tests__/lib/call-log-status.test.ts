import { describe, expect, it } from "vitest";

import { buildCallLogReplyInfo } from "@/lib/calls/call-log-status";

describe("call log reply info", () => {
  it("prefers CS replied over under review", () => {
    const info = buildCallLogReplyInfo({
      csReply: { agentName: "Agent", repliedAt: new Date("2026-12-01T10:00:00Z") },
      underReview: {
        underReviewById: "u1",
        underReviewAt: new Date("2026-12-01T09:00:00Z"),
        underReviewByName: "Other",
      },
    });
    expect(info.kind).toBe("cs_replied");
  });

  it("shows under review when no reply", () => {
    const info = buildCallLogReplyInfo({
      csReply: null,
      underReview: {
        underReviewById: "u1",
        underReviewAt: new Date("2026-12-01T09:00:00Z"),
        underReviewByName: "Sara",
      },
    });
    expect(info.kind).toBe("under_review");
    expect(info.agentName).toBe("Sara");
  });
});