import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  INBOX_LIVE_POLL_INTERVAL_MS,
} from "@/lib/notifications/inbox-live-poll";
const fakeFull = {
  itemsByTab: { callLogs: [], requestsAndFiles: [] },
  unreadCounts: { callLogs: 1, requestsAndFiles: 0, overdueTasks: 0, total: 1 },
  fetchedAt: "2026-12-09T12:00:10.000Z",
};

let busPosts: unknown[] = [];

vi.mock("@/lib/notifications/inbox-live-poll", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/notifications/inbox-live-poll")>();
  return {
    ...actual,
    fetchInboxSnapshot: vi.fn(async () => ({ ok: true, snapshot: fakeFull })),
    fetchInboxCountsSnapshot: vi.fn(async () => ({
      ok: true,
      snapshot: {
        unreadCounts: fakeFull.unreadCounts,
        fetchedAt: fakeFull.fetchedAt,
      },
    })),
  };
});

import {
  fetchInboxSnapshot,
} from "@/lib/notifications/inbox-live-poll";
import {
  handleInboxLiveBusMessageForTests,
  notifyInboxMarkRead,
  registerInboxLiveSubscriber,
  resetInboxLiveCoordinatorForTests,
  unregisterInboxLiveSubscriber,
} from "@/lib/notifications/inbox-live-coordinator";

function stubBrowserGlobals() {
  class FakeBroadcastChannel {
    name: string;
    onmessage: ((event: MessageEvent) => void) | null = null;
    constructor(name: string) {
      this.name = name;
    }
    postMessage(data: unknown) {
      busPosts.push(data);
    }
    close() {}
  }
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

beforeEach(() => {
  busPosts = [];
  stubBrowserGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
});

afterEach(() => {
  resetInboxLiveCoordinatorForTests();
  vi.mocked(fetchInboxSnapshot).mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("inbox live multi-tab broadcast", () => {
  it("does not broadcast after ordinary polls", async () => {
    const id = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await Promise.resolve();
    busPosts = [];
    vi.mocked(fetchInboxSnapshot).mockClear();

    await vi.advanceTimersByTimeAsync(INBOX_LIVE_POLL_INTERVAL_MS);
    await Promise.resolve();

    expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(0);
    expect(busPosts).toEqual([]);

    unregisterInboxLiveSubscriber(id);
  });

  it("broadcasts only on local mutation and never rebroadcasts after a remote poll", async () => {
    const id = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    await Promise.resolve();
    busPosts = [];

    notifyInboxMarkRead();
    await Promise.resolve();
    expect(busPosts).toHaveLength(1);
    expect(busPosts[0]).toMatchObject({ type: "mark-read" });

    busPosts = [];
    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "other-tab-remote",
    });
    await Promise.resolve();
    expect(busPosts).toEqual([]);
    expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(1);

    unregisterInboxLiveSubscriber(id);
  });

  it("keeps request count near interval cadence plus one mutation over 46s", async () => {
    const id = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    await Promise.resolve();
    const baseline = vi.mocked(fetchInboxSnapshot).mock.calls.length;

    for (let elapsed = 0; elapsed <= 46_000; elapsed += INBOX_LIVE_POLL_INTERVAL_MS) {
      await vi.advanceTimersByTimeAsync(INBOX_LIVE_POLL_INTERVAL_MS);
      await Promise.resolve();
    }

    notifyInboxMarkRead();
    await Promise.resolve();

    const total =
      vi.mocked(fetchInboxSnapshot).mock.calls.length - baseline;
    const maxIntervalTicks = Math.floor(46_000 / INBOX_LIVE_POLL_INTERVAL_MS) + 1;
    expect(total).toBeLessThanOrEqual(maxIntervalTicks + 2);

    unregisterInboxLiveSubscriber(id);
  });

  it("uses a 2s cooldown for broadcast-triggered polls", async () => {
    const id = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    let stableCalls = -1;
    await vi.waitFor(async () => {
      const calls = vi.mocked(fetchInboxSnapshot).mock.calls.length;
      expect(calls).toBeGreaterThan(0);
      await Promise.resolve();
      await Promise.resolve();
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(calls);
      stableCalls = calls;
    });
    const baseline = stableCalls;
    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "remote-tab",
    });
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(
        baseline + 1
      );
    });

    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "remote-tab",
    });
    await Promise.resolve();
    expect(vi.mocked(fetchInboxSnapshot).mock.calls.length - baseline).toBe(1);

    await vi.advanceTimersByTimeAsync(2_000);
    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "remote-tab",
    });
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length - baseline).toBe(
        2
      );
    });

    unregisterInboxLiveSubscriber(id);
  });
});
