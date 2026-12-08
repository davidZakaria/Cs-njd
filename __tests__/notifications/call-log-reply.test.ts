import { beforeEach, describe, expect, it, vi } from "vitest";

const mockTicketFindMany = vi.fn();

vi.mock("@/lib/prisma", () => ({
  basePrisma: {
    ticket: { findMany: (...args: unknown[]) => mockTicketFindMany(...args) },
  },
}));

function csRow(
  id: string,
  at: string,
  extra?: Partial<{
    repliesToCallLogId: string | null;
    status: string;
    pendingParty: string;
    updatedAt: string;
    unitId: string;
  }>
) {
  const when = new Date(at);
  return {
    id,
    unitId: extra?.unitId ?? "unit-1",
    status: extra?.status ?? "PENDING",
    pendingParty: extra?.pendingParty ?? "NONE",
    category: "GENERAL",
    noteKind: null,
    notes: "Follow-up",
    createdAt: when,
    updatedAt: extra?.updatedAt ? new Date(extra.updatedAt) : when,
    agent: null,
    repliesToCallLogId: extra?.repliesToCallLogId ?? null,
    createdBy: {
      id: "agent-1",
      name: "CS Agent",
      email: null,
      role: "CS_AGENT" as const,
    },
  };
}

function callRow(id: string, at: string, unitId = "unit-1") {
  const when = new Date(at);
  return {
    id,
    unitId,
    status: "PENDING" as const,
    pendingParty: "CUSTOMER_SERVICE" as const,
    category: "FEEDBACK_HISTORY" as const,
    noteKind: null,
    notes: "\u2063CL\u2063 Client called",
    createdAt: when,
    updatedAt: when,
    agent: null,
    repliesToCallLogId: null,
    createdBy: {
      id: "community-1",
      name: "Community",
      email: null,
      role: "COMMUNITY_MANAGEMENT" as const,
    },
  };
}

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
        callRow("call-1", callAt.toISOString(), "unit-1"),
        csRow("note-1", replyAt.toISOString()),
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
      underReviewByUserId: null,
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
      .mockResolvedValueOnce([callRow("call-2", callAt.toISOString(), "unit-2")]);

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
      underReviewByUserId: null,
    });
  });

  it("awaits CS reply when unit is unassigned and no qualifying note yet", async () => {
    const callAt = new Date("2026-11-22T10:00:00.000Z");

    mockTicketFindMany
      .mockResolvedValueOnce([
        {
          id: "call-3",
          unitId: "unit-3",
          createdAt: callAt,
          unit: { agentId: null, agent: null },
        },
      ])
      .mockResolvedValueOnce([callRow("call-3", callAt.toISOString(), "unit-3")]);

    const { attachCallLogReplyToItems } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const map = await attachCallLogReplyToItems(
      [{ id: "n-mgmt", dedupeKey: "call-log:call-3" }],
      "MANAGEMENT"
    );

    expect(map.get("n-mgmt")).toEqual({
      kind: "awaiting_cs_reply",
      agentName: null,
      repliedAt: null,
      underReviewByUserId: null,
    });
  });

  it("marks replied when a non-assigned CS agent adds a qualifying note", async () => {
    const callAt = new Date("2026-11-22T10:00:00.000Z");
    const replyAt = new Date("2026-11-22T11:00:00.000Z");

    mockTicketFindMany
      .mockResolvedValueOnce([
        {
          id: "call-4",
          unitId: "unit-4",
          createdAt: callAt,
          unit: {
            agentId: "assigned-agent",
            agent: { id: "assigned-agent", name: "Owner", email: null },
          },
        },
      ])
      .mockResolvedValueOnce([
        callRow("call-4", callAt.toISOString(), "unit-4"),
        {
          ...csRow("note-9", replyAt.toISOString(), { unitId: "unit-4" }),
          agent: { id: "other-cs", name: "Other CS", email: null },
          createdBy: {
            id: "other-cs",
            name: "Other CS",
            email: null,
            role: "CS_AGENT" as const,
          },
        },
      ]);

    const { attachCallLogReplyToItems } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const map = await attachCallLogReplyToItems(
      [{ id: "n-mgmt", dedupeKey: "call-log:call-4" }],
      "MANAGEMENT"
    );

    expect(map.get("n-mgmt")).toEqual({
      kind: "cs_replied",
      agentName: "Other CS",
      repliedAt: replyAt.toISOString(),
      underReviewByUserId: null,
    });
  });

  it("treats explicit call-log reply notes as CS replied for that call only", async () => {
    const callAt = new Date("2026-05-01T10:00:00.000Z");
    const replyAt = new Date("2026-05-01T11:00:00.000Z");

    const { buildCallLogReplyAssignments } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const rows = [
      callRow("call-linked", callAt.toISOString()),
      {
        ...csRow("reply-link", replyAt.toISOString()),
        repliesToCallLogId: "call-linked",
      },
    ];
    const map = buildCallLogReplyAssignments(
      [{ id: "call-linked", createdAt: callAt }],
      rows as import("@/lib/notifications/call-log-reply").UnitTicketReplyRow[]
    );
    expect(map.get("call-linked")?.agentName).toBe("CS Agent");
  });

  it("does not mark every older call when one legacy CS note is added", async () => {
    const { buildCallLogReplyAssignments } = await import(
      "@/lib/notifications/call-log-reply"
    );

    const call1At = new Date("2026-06-01T10:00:00.000Z");
    const call2At = new Date("2026-06-01T11:00:00.000Z");
    const replyAt = new Date("2026-06-01T12:00:00.000Z");

    const unitTickets = [
      callRow("call-a", call1At.toISOString()),
      callRow("call-b", call2At.toISOString()),
      csRow("note-legacy", replyAt.toISOString()),
    ];

    const map = buildCallLogReplyAssignments(
      [
        { id: "call-a", createdAt: call1At },
        { id: "call-b", createdAt: call2At },
      ],
      unitTickets as import("@/lib/notifications/call-log-reply").UnitTicketReplyRow[]
    );

    expect(map.has("call-a")).toBe(false);
    expect(map.get("call-b")?.agentName).toBe("CS Agent");
  });
});