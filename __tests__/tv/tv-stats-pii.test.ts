import { describe, expect, it } from "vitest";

import { TV_FORBIDDEN_JSON_KEYS } from "@/lib/tv/tv-stats-types";

function collectJsonKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") {
    return prefix ? [prefix] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectJsonKeys(item, `${prefix}[${index}]`)
    );
  }
  const record = value as Record<string, unknown>;
  return Object.entries(record).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    const childKeys = collectJsonKeys(child, path);
    return [path, ...childKeys];
  });
}

describe("TV stats PII guard", () => {
  it("documents forbidden keys for payload reviews", () => {
    expect(TV_FORBIDDEN_JSON_KEYS).toContain("email");
    expect(TV_FORBIDDEN_JSON_KEYS).toContain("unitCode");
  });

  it("sample aggregate payload contains no forbidden key names", () => {
    const sample = {
      generatedAt: new Date().toISOString(),
      cases: {
        openUnits: 3,
        resolvedUnits: 10,
        unassignedOpenUnits: 1,
        byStatus: { pending: 2, engineering: 1, legal: 0 },
        byCategory: {
          customerService: 1,
          feedbackHistory: 0,
          legal: 0,
          engineering: 1,
          general: 1,
        },
        newToday: 1,
        newThisWeek: 4,
        pendingWithParty: 2,
        byProject: [{ project: "Jura", openCount: 2 }],
      },
      portfolio: {
        totalUnits: 100,
        deliveredUnits: 40,
        deliveryOverdue: 5,
        legalRiskUnits: 2,
        followUpDueToday: 1,
        followUpOverdue: 0,
        overdueUnitCycleStages: 3,
      },
      callLogs: { awaitingCsReply: 2 },
      unitRequests: [{ approverKind: "LEGAL", pendingCount: 1 }],
      trend: [{ day: "2026-12-01", newCases: 2, resolvedCases: 1 }],
    };

    const keys = collectJsonKeys(sample).map((key) => key.split(".").pop()!);
    for (const forbidden of TV_FORBIDDEN_JSON_KEYS) {
      expect(keys).not.toContain(forbidden);
    }
  });
});