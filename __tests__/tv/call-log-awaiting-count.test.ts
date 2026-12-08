import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnitTicketReplyRow } from "@/lib/notifications/call-log-reply";
import { countAwaitingFromUnitTicketRows } from "@/lib/tv/call-log-awaiting-count";

const mockFindMany = vi.fn();

vi.mock("@/lib/prisma", () => ({
  activeTicketWhere: () => ({ deletedAt: null }),
  prisma: {
    ticket: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
  },
}));

function callRow(
  id: string,
  at: string,
  unitId = "unit-1"
): UnitTicketReplyRow {
  const when = new Date(at);
  return {
    id,
    unitId,
    status: "PENDING",
    pendingParty: "CUSTOMER_SERVICE",
    category: "FEEDBACK_HISTORY",
    noteKind: null,
    notes: "\u2063CL\u2063 Client called",
    createdAt: when,
    updatedAt: when,
    repliesToCallLogId: null,
    agent: null,
    createdBy: {
      id: "community-1",
      name: "Community",
      email: null,
      role: "COMMUNITY_MANAGEMENT",
    },
  };
}

function csReplyRow(
  callId: string,
  at: string,
  unitId = "unit-1"
): UnitTicketReplyRow {
  const when = new Date(at);
  return {
    id: `reply-${callId}`,
    unitId,
    status: "PENDING",
    pendingParty: "NONE",
    category: "GENERAL",
    noteKind: "CALL_LOG_REPLY",
    notes: "Thanks for calling",
    createdAt: when,
    updatedAt: when,
    repliesToCallLogId: callId,
    agent: { id: "cs-1", name: "CS", email: null },
    createdBy: {
      id: "cs-1",
      name: "CS Agent",
      email: null,
      role: "CS_AGENT",
    },
  };
}

describe("countCallLogsAwaitingCsReply", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("counts FEEDBACK_HISTORY inbound call logs without a CS reply", () => {
    const rows = [
      callRow("call-1", "2026-12-08T10:00:00.000Z"),
      callRow("call-2", "2026-12-08T11:00:00.000Z", "unit-2"),
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(2);
  });

  it("excludes calls answered via repliesToCallLogId (PR70 explicit link)", () => {
    const rows = [
      callRow("call-1", "2026-12-08T10:00:00.000Z"),
      csReplyRow("call-1", "2026-12-08T10:30:00.000Z"),
      callRow("call-2", "2026-12-08T11:00:00.000Z"),
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(1);
  });

  it("excludes calls marked under review (matches the inbox awaiting chip)", () => {
    const rows = [
      {
        ...callRow("call-1", "2026-12-08T10:00:00.000Z"),
        underReviewById: "cs-1",
        underReviewAt: new Date("2026-12-08T10:05:00.000Z"),
        underReviewBy: { name: "Fake CS", email: null },
      },
      callRow("call-2", "2026-12-08T11:00:00.000Z"),
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(1);
  });

  it("counts a call again once the under-review marker is cleared", () => {
    const rows = [
      {
        ...callRow("call-1", "2026-12-08T10:00:00.000Z"),
        underReviewById: null,
        underReviewAt: null,
        underReviewBy: null,
      },
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(1);
  });

  it("still counts as awaiting when the reviewer account was deleted (id cleared)", () => {
    const rows = [
      {
        ...callRow("call-1", "2026-12-08T10:00:00.000Z"),
        underReviewById: null,
        underReviewAt: new Date("2026-12-08T10:05:00.000Z"),
        underReviewBy: null,
      },
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(1);
  });

  it("a CS reply wins over an under-review marker and is not counted", () => {
    const rows = [
      {
        ...callRow("call-1", "2026-12-08T10:00:00.000Z"),
        underReviewById: "cs-1",
        underReviewAt: new Date("2026-12-08T10:05:00.000Z"),
        underReviewBy: { name: "Fake CS", email: null },
      },
      csReplyRow("call-1", "2026-12-08T10:30:00.000Z"),
    ];
    expect(countAwaitingFromUnitTicketRows(rows)).toBe(0);
  });

  it("loads all active tickets (not only CUSTOMER_SERVICE category)", async () => {
    const { countCallLogsAwaitingCsReply } = await import(
      "@/lib/tv/call-log-awaiting-count"
    );
    mockFindMany.mockResolvedValueOnce([
      callRow("call-1", "2026-12-08T10:00:00.000Z"),
    ]);

    await expect(countCallLogsAwaitingCsReply()).resolves.toBe(1);
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ deletedAt: null }),
        select: expect.any(Object),
      })
    );
    expect(mockFindMany.mock.calls[0]?.[0]?.where?.category).toBeUndefined();
  });
});