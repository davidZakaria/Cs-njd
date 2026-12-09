import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getInboxLiveLocalTabIdForTests,
  getSharedInboxSyncGuard,
  handleInboxLiveBusMessageForTests,
  notifyInboxMarkRead,
  registerInboxLiveSubscriber,
  requestInboxLivePoll,
  resetInboxLiveCoordinatorForTests,
  unregisterInboxLiveSubscriber,
  updateInboxLiveSubscriberMode,
} from "@/lib/notifications/inbox-live-coordinator";

const fakeFull = {
  itemsByTab: { callLogs: [], requestsAndFiles: [] },
  unreadCounts: { callLogs: 2, requestsAndFiles: 1, overdueTasks: 0, total: 3 },
  fetchedAt: "2026-12-09T12:00:10.000Z",
};

const fakeFullNewer = {
  ...fakeFull,
  unreadCounts: { callLogs: 0, requestsAndFiles: 0, overdueTasks: 0, total: 0 },
  fetchedAt: "2026-12-09T12:00:20.000Z",
};

const fakeCounts = {
  unreadCounts: { callLogs: 5, requestsAndFiles: 0, overdueTasks: 0, total: 5 },
  fetchedAt: "2026-12-09T12:00:08.000Z",
};

vi.mock("@/lib/notifications/inbox-live-poll", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/notifications/inbox-live-poll")>();
  return {
    ...actual,
    fetchInboxSnapshot: vi.fn(),
    fetchInboxCountsSnapshot: vi.fn(),
  };
});

import {
  fetchInboxCountsSnapshot,
  fetchInboxSnapshot,
  INBOX_LIVE_POLL_INTERVAL_MS,
} from "@/lib/notifications/inbox-live-poll";

let windowListeners: Record<string, Set<(...args: unknown[]) => void>>;
let documentListeners: Record<string, Set<(...args: unknown[]) => void>>;

function stubBrowserGlobals() {
  windowListeners = { focus: new Set() };
  documentListeners = { visibilitychange: new Set() };

  class FakeBroadcastChannel {
    onmessage: ((event: MessageEvent) => void) | null = null;
    postMessage() {}
    close() {}
  }
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  vi.stubGlobal("window", {
    addEventListener: vi.fn((type: string, handler: (...args: unknown[]) => void) => {
      windowListeners[type]?.add(handler);
    }),
    removeEventListener: vi.fn((type: string, handler: (...args: unknown[]) => void) => {
      windowListeners[type]?.delete(handler);
    }),
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: vi.fn((type: string, handler: (...args: unknown[]) => void) => {
      documentListeners[type]?.add(handler);
    }),
    removeEventListener: vi.fn((type: string, handler: (...args: unknown[]) => void) => {
      documentListeners[type]?.delete(handler);
    }),
  });
}

beforeEach(() => {
  stubBrowserGlobals();
});

afterEach(() => {
  vi.useRealTimers();
  resetInboxLiveCoordinatorForTests();
  vi.mocked(fetchInboxSnapshot).mockReset();
  vi.mocked(fetchInboxCountsSnapshot).mockReset();
  vi.unstubAllGlobals();
});

describe("inbox live coordinator", () => {
  it("fans a full poll out to a listen-only sidebar subscriber", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageCounts: number[] = [];
    const sidebarCounts: number[] = [];

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: (snapshot) => {
        pageCounts.push(snapshot.unreadCounts.total);
      },
      onCounts: () => {},
    });

    const sidebarId = registerInboxLiveSubscriber({
      mode: "listen-only",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: (snapshot) => {
        sidebarCounts.push(snapshot.unreadCounts.total);
      },
    });

    await requestInboxLivePoll("manual");
    expect(pageCounts).toEqual([3]);
    expect(sidebarCounts).toEqual([3]);

    unregisterInboxLiveSubscriber(pageId);
    unregisterInboxLiveSubscriber(sidebarId);
  });

  it("does not fan counts-only polls to listen-only subscribers", async () => {
    vi.mocked(fetchInboxCountsSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeCounts,
    });

    const listenOnlyTotals: number[] = [];
    const countsId = registerInboxLiveSubscriber({
      mode: "counts",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    const listenId = registerInboxLiveSubscriber({
      mode: "listen-only",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: (snapshot) => {
        listenOnlyTotals.push(snapshot.unreadCounts.total);
      },
    });

    await requestInboxLivePoll("manual");
    expect(listenOnlyTotals).toEqual([]);

    unregisterInboxLiveSubscriber(countsId);
    unregisterInboxLiveSubscriber(listenId);
  });

  it("polls counts-only when no full subscriber is registered", async () => {
    vi.mocked(fetchInboxCountsSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeCounts,
    });

    const totals: number[] = [];
    const id = registerInboxLiveSubscriber({
      mode: "counts",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: (snapshot) => {
        totals.push(snapshot.unreadCounts.total);
      },
    });

    await requestInboxLivePoll("manual");
    expect(fetchInboxCountsSnapshot).toHaveBeenCalled();
    expect(fetchInboxSnapshot).not.toHaveBeenCalled();
    expect(totals).toEqual([5]);

    unregisterInboxLiveSubscriber(id);
  });

  it("after mark-as-read, applies the next poll response with a fresh request id", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    let latestTotal: number | null = null;
    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: (snapshot) => {
        latestTotal = snapshot.unreadCounts.total;
      },
      onCounts: () => {},
    });

    const sidebarId = registerInboxLiveSubscriber({
      mode: "listen-only",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: (snapshot) => {
        latestTotal = snapshot.unreadCounts.total;
      },
    });

    await requestInboxLivePoll("manual");
    expect(latestTotal).toBe(3);

    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFullNewer,
    });

    notifyInboxMarkRead();
    expect(getSharedInboxSyncGuard().lastMarkReadRequestId).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(latestTotal).toBe(0);

    unregisterInboxLiveSubscriber(pageId);
    unregisterInboxLiveSubscriber(sidebarId);
  });

  it("does not start a second fetch while a slow request is in flight", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(0);
    });
    await vi.waitFor(async () => {
      await requestInboxLivePoll("manual");
      await new Promise((r) => setTimeout(r, 0));
      const last = vi.mocked(fetchInboxSnapshot).mock.results.at(-1);
      expect(last?.type).toBe("return");
    });

    let releaseFirst: (() => void) | undefined;
    const gate = new Promise<{ ok: true; snapshot: typeof fakeFull }>((resolve) => {
      releaseFirst = () => resolve({ ok: true, snapshot: fakeFull });
    });
    vi.mocked(fetchInboxSnapshot).mockImplementation(() => gate);
    vi.mocked(fetchInboxSnapshot).mockClear();

    vi.useFakeTimers();
    try {
      void requestInboxLivePoll("manual");
      await Promise.resolve();
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(1);

      await vi.advanceTimersByTimeAsync(INBOX_LIVE_POLL_INTERVAL_MS);
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(1);

      for (const handler of windowListeners.focus) {
        handler();
      }
      await Promise.resolve();
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(1);

      releaseFirst?.();
      await Promise.resolve();
    } finally {
      vi.useRealTimers();
      unregisterInboxLiveSubscriber(pageId);
    }
  });

  it("runs a queued broadcast poll after in-flight work even inside the cooldown", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(0);
    });

    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "remote-tab-1",
    });
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(1);
    });

    let releaseSlow: (() => void) | undefined;
    const slowGate = new Promise<{ ok: true; snapshot: typeof fakeFull }>(
      (resolve) => {
        releaseSlow = () => resolve({ ok: true, snapshot: fakeFull });
      }
    );
    vi.mocked(fetchInboxSnapshot).mockImplementation(() => slowGate);
    const baseline = vi.mocked(fetchInboxSnapshot).mock.calls.length;

    void requestInboxLivePoll("manual");
    await Promise.resolve();
    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "remote-tab-2",
    });
    await Promise.resolve();
    expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(baseline + 1);

    releaseSlow?.();
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBe(baseline + 2);
    });

    unregisterInboxLiveSubscriber(pageId);
  });

  it("does not broadcast invalidate after a successful local poll", async () => {
    const postMessage = vi.fn();
    class FakeBroadcastChannel {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage = postMessage;
      close() {}
    }
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);

    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    expect(postMessage).not.toHaveBeenCalled();

    unregisterInboxLiveSubscriber(pageId);
  });

  it("invalidate from another tab triggers a single local poll without snapshot payload", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    await vi.waitFor(() => {
      expect(vi.mocked(fetchInboxSnapshot).mock.calls.length).toBeGreaterThan(0);
    });
    vi.mocked(fetchInboxSnapshot).mockClear();

    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: "other-tab-fake",
    });
    await vi.waitFor(() => {
      expect(fetchInboxSnapshot).toHaveBeenCalledTimes(1);
    });

    unregisterInboxLiveSubscriber(pageId);
  });

  it("ignores invalidate signals from the same tab id", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    vi.mocked(fetchInboxSnapshot).mockClear();

    handleInboxLiveBusMessageForTests({
      type: "invalidate",
      sourceTabId: getInboxLiveLocalTabIdForTests(),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchInboxSnapshot).not.toHaveBeenCalled();

    unregisterInboxLiveSubscriber(pageId);
  });

  it("mark-as-read triggers only one full poll in the local tab", async () => {
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    vi.mocked(fetchInboxSnapshot).mockClear();

    notifyInboxMarkRead();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fetchInboxSnapshot).toHaveBeenCalledTimes(1);

    unregisterInboxLiveSubscriber(pageId);
  });

  it("removes focus and visibility listeners when the timer tears down", async () => {
    vi.mocked(fetchInboxCountsSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeCounts,
    });

    const id = registerInboxLiveSubscriber({
      mode: "counts",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    expect(windowListeners.focus.size).toBe(1);
    expect(documentListeners.visibilitychange.size).toBe(1);

    unregisterInboxLiveSubscriber(id);

    expect(windowListeners.focus.size).toBe(0);
    expect(documentListeners.visibilitychange.size).toBe(0);
    expect(window.removeEventListener).toHaveBeenCalledWith(
      "focus",
      expect.any(Function)
    );
    expect(document.removeEventListener).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function)
    );
  });

  it("switches sidebar from counts polling to listen-only on the notifications page", async () => {
    vi.mocked(fetchInboxCountsSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeCounts,
    });
    vi.mocked(fetchInboxSnapshot).mockResolvedValue({
      ok: true,
      snapshot: fakeFull,
    });

    const id = registerInboxLiveSubscriber({
      mode: "counts",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    const countsCallsAfterRegister = vi.mocked(fetchInboxCountsSnapshot).mock.calls
      .length;

    updateInboxLiveSubscriberMode(id, "listen-only");
    expect(fetchInboxSnapshot).not.toHaveBeenCalled();

    const pageId = registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });

    await requestInboxLivePoll("manual");
    expect(fetchInboxSnapshot).toHaveBeenCalled();
    expect(vi.mocked(fetchInboxCountsSnapshot).mock.calls.length).toBe(
      countsCallsAfterRegister
    );

    unregisterInboxLiveSubscriber(id);
    unregisterInboxLiveSubscriber(pageId);
  });
});
