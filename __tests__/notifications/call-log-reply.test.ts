import { beforeEach, describe, expect, it, vi } from "vitest";

const mockTicketFindMany = vi.fn();

vi.mock("@/lib/prisma", () => ({
  basePrisma: {
    ticket: { findMany: (...args: unknown[]) => mockTicketFindMany(...args) },
  },
}));

describe("call log CS reply status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks replied when a qualifying note is added after the call", async () => {
    const callAt = new Date("2026-11-22T10:00:00.000Z");
    const replyAt = new Date("2026-11-22T11:00:00.000Z");

    mockTicketFindMany
      .mockResolvedValueOnce([
        {
          id: "call-1",
          unitId: "unit-1",
          createdAt: callAt,
          unit: {
            agentId: "agent-1",
            agent: { id: "agent-1", name: "CS Agent", email: null },
          },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "call-1",
          unitId: "unit-1",
          status: "PENDING",
          pendingParty: "CUSTOMER_SERVICE",
          createdAt: callAt,
          updatedAt: callAt,
          agent: null,
          createdBy: {
            id: "community-1",
            name: "Community",
            email: null,
            role: "COMMUNITY_MANAGEMENT",
          },
        },
        {
          id: "note-1",
          unitId: "unit-1",
          status: "PENDING",
          pendingParty: "NONE",
          createdAt: replyAt,
          updatedAt: replyAt,
          agent: { id: "agent-1", name: "CS Agent", email: null },
          createdBy: {
            id: "agent-1",
            name: "CS Agent",
            email: null,
            role: "CS_AGENT",
          },
        },
      ]);

    const { attachCallLogReplyToItems } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const map = await attachCallLogReplyToItems(
      [{ id: "n-mgmt", dedupeKey: "call-log:call-1" }],
      "MANAGEMENT"
    );

    expect(map.get("n-mgmt")).toEqual({
      kind: "cs_replied",
      agentName: "CS Agent",
      repliedAt: replyAt.toISOString(),
    });
  });

  it("stays awaiting when agent has only opened the notification", async () => {
    const callAt = new Date("2026-11-22T10:00:00.000Z");

    mockTicketFindMany
      .mockResolvedValueOnce([
        {
          id: "call-2",
          unitId: "unit-2",
          createdAt: callAt,
          unit: {
            agentId: "agent-1",
            agent: { id: "agent-1", name: "CS Agent", email: null },
          },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "call-2",
          unitId: "unit-2",
          status: "PENDING",
          pendingParty: "CUSTOMER_SERVICE",
          createdAt: callAt,
          updatedAt: callAt,
          agent: null,
          createdBy: {
            id: "community-1",
            name: "Community",
            email: null,
            role: "COMMUNITY_MANAGEMENT",
          },
        },
      ]);

    const { attachCallLogReplyToItems } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const map = await attachCallLogReplyToItems(
      [{ id: "n-mgmt", dedupeKey: "call-log:call-2" }],
      "MANAGEMENT"
    );

    expect(map.get("n-mgmt")).toEqual({
      kind: "awaiting_cs_reply",
      agentName: "CS Agent",
      repliedAt: null,
    });
  });

  it("reports no CS agent when unit is unassigned", async () => {
    mockTicketFindMany.mockResolvedValueOnce([
      {
        id: "call-3",
        unitId: "unit-3",
        createdAt: new Date(),
        unit: { agentId: null, agent: null },
      },
    ]);

    const { attachCallLogReplyToItems } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const map = await attachCallLogReplyToItems(
      [{ id: "n-mgmt", dedupeKey: "call-log:call-3" }],
      "MANAGEMENT"
    );

    expect(map.get("n-mgmt")).toEqual({
      kind: "no_agent",
      agentName: null,
      repliedAt: null,
    });
    expect(mockTicketFindMany).toHaveBeenCalledTimes(1);
  });
});