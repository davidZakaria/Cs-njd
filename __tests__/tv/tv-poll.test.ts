import { describe, expect, it } from "vitest";

import {
  initialTvPollState,
  markTvPollFailure,
  markTvPollSuccess,
  TV_REFRESH_INTERVAL_MS,
} from "@/lib/tv/tv-poll";
import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";

const samplePayload = {
  generatedAt: "2026-12-08T12:00:00.000Z",
  cases: {
    openUnits: 1,
    resolvedUnits: 2,
    unassignedOpenUnits: 0,
    byStatus: { pending: 1, engineering: 0, legal: 0 },
    byCategory: {
      customerService: 0,
      feedbackHistory: 0,
      legal: 0,
      engineering: 0,
      general: 1,
    },
    newToday: 0,
    newThisWeek: 1,
    pendingWithParty: 0,
    byProject: [],
  },
  portfolio: {
    totalUnits: 1,
    deliveredUnits: 0,
    deliveryOverdue: 0,
    legalRiskUnits: 0,
    followUpDueToday: 0,
    followUpOverdue: 0,
    overdueUnitCycleStages: 0,
  },
  callLogs: { awaitingCsReply: 0 },
  unitRequests: [],
  trend: [],
} satisfies TvDisplayStatsPayload;

describe("TV polling state", () => {
  it("refreshes every 60 seconds by convention", () => {
    expect(TV_REFRESH_INTERVAL_MS).toBe(60_000);
  });

  it("keeps last data and marks stale on failed refresh", () => {
    const seed = initialTvPollState(samplePayload);
    const failed = markTvPollFailure(seed, "network");
    expect(failed.data).toEqual(samplePayload);
    expect(failed.isStale).toBe(true);
    expect(failed.error).toBe("network");
  });

  it("clears stale flag after a successful refresh", () => {
    const stale = markTvPollFailure(initialTvPollState(samplePayload), "timeout");
    const fresh = markTvPollSuccess(stale, {
      ...samplePayload,
      cases: { ...samplePayload.cases, openUnits: 2 },
    });
    expect(fresh.isStale).toBe(false);
    expect(fresh.data?.cases.openUnits).toBe(2);
  });
});