import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getSharedInboxSyncGuard,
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
} from "@/lib/notifications/inbox-live-poll";

function stubBrowserGlobals() {
  class FakeBroadcastChannel {
    onmessage: ((event: MessageEvent) => void) | null = null;
    postMessage() {}
    close() {}
  }
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

beforeEach(() => {
  stubBrowserGlobals();
});

afterEach(() => {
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

  it("after mark-as-read, ignores stale full snapshots until a newer read arrives", async () => {
    let fullPolls = 0;
    vi.mocked(fetchInboxSnapshot).mockImplementation(async () => {
      fullPolls += 1;
      if (fullPolls <= 2) {
        return { ok: true, snapshot: fakeFull };
      }
      return { ok: true, snapshot: fakeFullNewer };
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

    notifyInboxMarkRead(Date.parse("2026-12-09T12:00:15.000Z"));
    expect(getSharedInboxSyncGuard().lastMarkReadAtMs).not.toBeNull();

    await requestInboxLivePoll("manual");
    expect(latestTotal).toBe(3);

    await requestInboxLivePoll("manual");
    expect(latestTotal).toBe(0);

    unregisterInboxLiveSubscriber(pageId);
    unregisterInboxLiveSubscriber(sidebarId);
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
