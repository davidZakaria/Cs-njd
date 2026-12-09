import { describe, expect, it, vi } from "vitest";

import {
  buildInboxSnapshotUrl,
  fetchInboxCountsSnapshot,
  fetchInboxSnapshot,
  INBOX_LIVE_POLL_INTERVAL_MS,
  isNewerSnapshot,
  shouldRunInboxPoll,
} from "@/lib/notifications/inbox-live-poll";
import {
  countCallLogInboxFilters,
  matchesCallLogInboxFilter,
} from "@/lib/notifications/call-log-inbox-filters";

const fakeSnapshot = {
  itemsByTab: {
    callLogs: [
      {
        id: "notif-fake-1",
        title: "Call logged",
        message: "Fake Community User · Unit A-101",
        isRead: false,
        link: "/units/unit-fake-1?tab=timeline",
        createdAt: "2026-12-09T12:00:00.000Z",
        callLogReply: {
          kind: "awaiting_cs_reply",
          agentName: null,
          repliedAt: null,
        },
      },
    ],
    requestsAndFiles: [],
  },
  unreadCounts: { callLogs: 1, requestsAndFiles: 0, overdueTasks: 0, total: 1 },
  fetchedAt: "2026-12-09T12:00:05.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("inbox live poll scheduling", () => {
  it("polls every 15 seconds while visible", () => {
    expect(INBOX_LIVE_POLL_INTERVAL_MS).toBe(15_000);
  });

  it("skips interval ticks while the tab is hidden", () => {
    expect(
      shouldRunInboxPoll({
        trigger: "interval",
        inFlight: false,
        visibilityState: "hidden",
        lastSuccessAt: null,
        now: 10_000,
      })
    ).toBe(false);
  });

  it("refreshes when the tab becomes visible or the window regains focus", () => {
    for (const trigger of ["visible", "focus"] as const) {
      expect(
        shouldRunInboxPoll({
          trigger,
          inFlight: false,
          visibilityState: "visible",
          lastSuccessAt: 0,
          now: 10_000,
        })
      ).toBe(true);
    }
  });

  it("never overlaps an in-flight request", () => {
    expect(
      shouldRunInboxPoll({
        trigger: "manual",
        inFlight: true,
        visibilityState: "visible",
        lastSuccessAt: null,
        now: 10_000,
      })
    ).toBe(false);
  });

  it("can skip the broadcast cooldown for a queued rerun", () => {
    expect(
      shouldRunInboxPoll({
        trigger: "broadcast",
        inFlight: false,
        visibilityState: "visible",
        lastSuccessAt: null,
        lastBroadcastPollAt: 9_900,
        skipBroadcastCooldown: true,
        now: 10_000,
      })
    ).toBe(true);
  });

  it("collapses broadcast-triggered polls inside the 2s cooldown", () => {
    expect(
      shouldRunInboxPoll({
        trigger: "broadcast",
        inFlight: false,
        visibilityState: "visible",
        lastSuccessAt: null,
        lastBroadcastPollAt: 9_000,
        now: 10_000,
      })
    ).toBe(false);
    expect(
      shouldRunInboxPoll({
        trigger: "broadcast",
        inFlight: false,
        visibilityState: "visible",
        lastSuccessAt: null,
        lastBroadcastPollAt: 7_000,
        now: 10_000,
      })
    ).toBe(true);
  });

  it("collapses focus + visibility bursts right after a successful read", () => {
    expect(
      shouldRunInboxPoll({
        trigger: "focus",
        inFlight: false,
        visibilityState: "visible",
        lastSuccessAt: 9_000,
        now: 10_000,
      })
    ).toBe(false);
    expect(
      shouldRunInboxPoll({
        trigger: "manual",
        inFlight: false,
        visibilityState: "visible",
        lastSuccessAt: 9_000,
        now: 10_000,
      })
    ).toBe(true);
  });
});

describe("inbox snapshot fetch", () => {
  it("requests the locale-specific endpoint with no-store", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(fakeSnapshot));
    const result = await fetchInboxSnapshot(
      "ar",
      fetchMock as unknown as typeof fetch
    );
    expect(buildInboxSnapshotUrl("ar")).toBe(
      "/api/notifications/inbox?locale=ar"
    );
    expect(buildInboxSnapshotUrl("fr")).toBe(
      "/api/notifications/inbox?locale=en"
    );
    expect(buildInboxSnapshotUrl("ar", "counts")).toBe(
      "/api/notifications/inbox?locale=ar&scope=counts"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications/inbox?locale=ar",
      expect.objectContaining({ cache: "no-store", credentials: "include" })
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.snapshot.itemsByTab.callLogs).toHaveLength(1);
    }
  });

  it("requests counts-only with scope=counts", async () => {
    const countsBody = {
      unreadCounts: fakeSnapshot.unreadCounts,
      fetchedAt: "2026-12-09T12:00:05.000Z",
    };
    const fetchMock = vi.fn(async () => jsonResponse(countsBody));
    const result = await fetchInboxCountsSnapshot(
      "en",
      fetchMock as unknown as typeof fetch
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications/inbox?locale=en&scope=counts",
      expect.objectContaining({ cache: "no-store", credentials: "include" })
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.snapshot.unreadCounts.total).toBe(1);
    }
  });

  it("reports failure on 401 so the UI keeps its last good data", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: "Unauthorized" }, 401)
    );
    const result = await fetchInboxSnapshot(
      "en",
      fetchMock as unknown as typeof fetch
    );
    expect(result).toEqual({ ok: false, status: 401 });
  });

  it("reports failure on network errors and malformed bodies", async () => {
    const networkFail = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(
      await fetchInboxSnapshot("en", networkFail as unknown as typeof fetch)
    ).toEqual({ ok: false, status: null });

    const malformed = vi.fn(async () => jsonResponse({ hello: "world" }));
    expect(
      await fetchInboxSnapshot("en", malformed as unknown as typeof fetch)
    ).toEqual({ ok: false, status: 200 });
  });

  it("drops snapshots older than the one already applied", () => {
    expect(isNewerSnapshot({ fetchedAt: "2026-12-09T12:00:05Z" }, null)).toBe(
      true
    );
    expect(
      isNewerSnapshot(
        { fetchedAt: "2026-12-09T12:00:04Z" },
        "2026-12-09T12:00:05Z"
      )
    ).toBe(false);
    expect(
      isNewerSnapshot(
        { fetchedAt: "2026-12-09T12:00:06Z" },
        "2026-12-09T12:00:05Z"
      )
    ).toBe(true);
  });
});

describe("call-log inbox chip counts", () => {
  // Mirrors the reported screen: 37 call logs, 4 with a CS reply, 0 under review.
  const items = [
    ...Array.from({ length: 33 }, () => ({
      callLogReply: { kind: "awaiting_cs_reply" },
    })),
    ...Array.from({ length: 4 }, () => ({
      callLogReply: { kind: "cs_replied" },
    })),
  ];

  it("counts each chip with the same predicate as the filtered list", () => {
    const counts = countCallLogInboxFilters(items);
    expect(counts).toEqual({
      all: 37,
      awaiting_cs_reply: 33,
      under_review: 0,
    });
    for (const filter of ["all", "awaiting_cs_reply", "under_review"] as const) {
      expect(
        items.filter((item) => matchesCallLogInboxFilter(item, filter)).length
      ).toBe(counts[filter]);
    }
  });

  it("treats items without reply info as awaiting, in both count and list", () => {
    const withMissing = [...items, { callLogReply: null }];
    const counts = countCallLogInboxFilters(withMissing);
    expect(counts.awaiting_cs_reply).toBe(34);
    expect(
      withMissing.filter((item) =>
        matchesCallLogInboxFilter(item, "awaiting_cs_reply")
      ).length
    ).toBe(34);
  });
});
