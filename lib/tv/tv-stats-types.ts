import type { UnitRequestApproverKind } from "@prisma/client";

export type TvCaseStatusBreakdown = {
  pending: number;
  engineering: number;
  legal: number;
};

export type TvCaseCategoryBreakdown = {
  customerService: number;
  feedbackHistory: number;
  legal: number;
  engineering: number;
  general: number;
};

export type TvProjectOpenSlice = {
  project: string;
  openCount: number;
};

export type TvDailyTrendPoint = {
  /** yyyy-MM-dd in server local calendar */
  day: string;
  newCases: number;
  resolvedCases: number;
};

export type TvUnitRequestDepartmentSlice = {
  approverKind: UnitRequestApproverKind;
  pendingCount: number;
};

export type TvAgentLeaderboardRow = {
  name: string;
  resolvedThisMonth: number;
};

/** Aggregate-only payload — must not include PII field names or values. */
export type TvDisplayStatsPayload = {
  generatedAt: string;
  cases: {
    openUnits: number;
    resolvedUnits: number;
    unassignedOpenUnits: number;
    byStatus: TvCaseStatusBreakdown;
    byCategory: TvCaseCategoryBreakdown;
    newToday: number;
    newThisWeek: number;
    pendingWithParty: number;
    byProject: TvProjectOpenSlice[];
  };
  portfolio: {
    totalUnits: number;
    deliveredUnits: number;
    deliveryOverdue: number;
    legalRiskUnits: number;
    followUpDueToday: number;
    followUpOverdue: number;
    overdueUnitCycleStages: number;
  };
  callLogs: {
    awaitingCsReply: number;
  };
  unitRequests: TvUnitRequestDepartmentSlice[];
  trend: TvDailyTrendPoint[];
  agentLeaderboard?: TvAgentLeaderboardRow[];
};

/** Keys that must never appear in serialized TV stats (PII guard for tests). */
export const TV_FORBIDDEN_JSON_KEYS = [
  "email",
  "phone",
  "client",
  "clientName",
  "nationalId",
  "unitCode",
  "notes",
  "password",
  "twoFactorSecret",
] as const;