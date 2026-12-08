import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";

/** Placeholder aggregates when the DB is unreachable during TV server render. */
export function emptyTvDisplayStats(now = new Date()): TvDisplayStatsPayload {
  return {
    generatedAt: now.toISOString(),
    cases: {
      openUnits: 0,
      resolvedUnits: 0,
      unassignedOpenUnits: 0,
      byStatus: { pending: 0, engineering: 0, legal: 0 },
      byCategory: {
        customerService: 0,
        feedbackHistory: 0,
        legal: 0,
        engineering: 0,
        general: 0,
      },
      newToday: 0,
      newThisWeek: 0,
      pendingWithParty: 0,
      byProject: [],
    },
    portfolio: {
      totalUnits: 0,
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
  };
}