import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakeFull = {
  itemsByTab: { callLogs: [], requestsAndFiles: [] },
  unreadCounts: { callLogs: 2, requestsAndFiles: 1, overdueTasks: 0, total: 3 },
  fetchedAt: "2026-12-09T12:00:10.000Z",
};

type TabCoordinator = typeof import("@/lib/notifications/inbox-live-coordinator");

function createSharedBroadcastChannel(spy: (data: unknown) => void) {
  const instances = new Set<{
    onmessage: ((event: MessageEvent) => void) | null;
    postMessage: (data: unknown) => void;
    close: () => void;
  }>();

  class SharedBroadcastChannel {
    onmessage: ((event: MessageEvent) => void) | null = null;
    postMessage: (data: unknown) => void;

    constructor(_name: string) {
      instances.add(this);
      this.postMessage = (data: unknown) => {
        spy(data);
        for (const inst of instances) {
          if (inst !== this && inst.onmessage) {
            inst.onmessage({ data } as MessageEvent);
          }
        }
      };
    }

    close() {
      instances.delete(this);
    }
  }

  return SharedBroadcastChannel;
}

async function loadTabCoordinator(spy: (data: unknown) => void): Promise<{
  mod: TabCoordinator;
  fetchInboxSnapshot: ReturnType<typeof vi.fn>;
}> {
  vi.resetModules();

  const isUserIdlePaused = vi.fn(() => false);
  vi.doMock("@/lib/live-refresh/user-idle", async (importOriginal) => {
    const actual =
      await importOriginal<typeof import("@/lib/live-refresh/user-idle")>();
    return { ...actual, isUserIdlePaused, ensureUserIdleListeners: vi.fn() };
  });

  vi.doMock("@/lib/live/live-connection", () => ({
    subscribeLive: () => () => undefined,
  }));

  const fetchInboxSnapshot = vi.fn(async () => ({ ok: true as const, snapshot: fakeFull }));
  const fetchInboxCountsSnapshot = vi.fn(async () => ({
    ok: true as const,
    snapshot: {
      unreadCounts: fakeFull.unreadCounts,
      fetchedAt: fakeFull.fetchedAt,
    },
  }));

  vi.doMock("@/lib/notifications/inbox-live-poll", async (importOriginal) => {
    const actual =
      await importOriginal<typeof import("@/lib/notifications/inbox-live-poll")>();
    return {
      ...actual,
      fetchInboxSnapshot,
      fetchInboxCountsSnapshot,
    };
  });

  vi.stubGlobal("BroadcastChannel", createSharedBroadcastChannel(spy));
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

  const mod = await import("@/lib/notifications/inbox-live-coordinator");
  return { mod, fetchInboxSnapshot };
}

describe("inbox live coordinator SSE", () => {
  const tabs: Array<{
    mod: TabCoordinator;
    fetchInboxSnapshot: ReturnType<typeof vi.fn>;
    subscriberId: number;
  }> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    tabs.length = 0;
  });

  afterEach(async () => {
    for (const tab of tabs) {
      tab.mod.unregisterInboxLiveSubscriber(tab.subscriberId);
      tab.mod.resetInboxLiveCoordinatorForTests();
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("does not broadcast on BroadcastChannel when SSE triggers a poll", async () => {
    const busPosts: unknown[] = [];
    const tabA = await loadTabCoordinator((data) => busPosts.push(data));
    const tabB = await loadTabCoordinator((data) => busPosts.push(data));
    const tabC = await loadTabCoordinator((data) => busPosts.push(data));

    for (const tab of [tabA, tabB, tabC]) {
      const subscriberId = tab.mod.registerInboxLiveSubscriber({
        mode: "full",
        locale: "en",
        onFullSnapshot: () => {},
        onCounts: () => {},
      });
      tabs.push({ ...tab, subscriberId });
      await vi.waitFor(() => {
        expect(tab.fetchInboxSnapshot.mock.calls.length).toBeGreaterThan(0);
      });
      tab.fetchInboxSnapshot.mockClear();
    }

    busPosts.length = 0;

    tabA.mod.triggerInboxLiveStreamMessageForTests({ e: [{ t: "notification" }] });
    tabB.mod.triggerInboxLiveStreamMessageForTests({ e: [{ t: "ticket" }] });
    tabC.mod.triggerInboxLiveStreamMessageForTests({ e: [{ t: "request" }] });

    await vi.advanceTimersByTimeAsync(1_500);

    expect(tabA.fetchInboxSnapshot).toHaveBeenCalledTimes(1);
    expect(tabB.fetchInboxSnapshot).toHaveBeenCalledTimes(1);
    expect(tabC.fetchInboxSnapshot).toHaveBeenCalledTimes(1);
    expect(busPosts).toHaveLength(0);
  });

  it("skips SSE-triggered polls while user idle (no network, no broadcast)", async () => {
    const busPosts: unknown[] = [];
    vi.resetModules();

    const isUserIdlePaused = vi.fn(() => true);
    vi.doMock("@/lib/live-refresh/user-idle", async (importOriginal) => {
      const actual =
        await importOriginal<typeof import("@/lib/live-refresh/user-idle")>();
      return { ...actual, isUserIdlePaused, ensureUserIdleListeners: vi.fn() };
    });
    vi.doMock("@/lib/live/live-connection", () => ({
      subscribeLive: () => () => undefined,
    }));

    const fetchInboxSnapshot = vi.fn(async () => ({ ok: true as const, snapshot: fakeFull }));
    vi.doMock("@/lib/notifications/inbox-live-poll", async (importOriginal) => {
      const actual =
        await importOriginal<typeof import("@/lib/notifications/inbox-live-poll")>();
      return {
        ...actual,
        fetchInboxSnapshot,
        fetchInboxCountsSnapshot: vi.fn(),
      };
    });

    vi.stubGlobal("BroadcastChannel", createSharedBroadcastChannel((data) => busPosts.push(data)));
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const mod = await import("@/lib/notifications/inbox-live-coordinator");
    const subscriberId = mod.registerInboxLiveSubscriber({
      mode: "full",
      locale: "en",
      onFullSnapshot: () => {},
      onCounts: () => {},
    });
    tabs.push({ mod, fetchInboxSnapshot, subscriberId });

    expect(fetchInboxSnapshot).not.toHaveBeenCalled();
    busPosts.length = 0;

    mod.triggerInboxLiveStreamMessageForTests({ e: [{ t: "notification" }] });
    mod.flushInboxLiveStreamPollForTests();
    await vi.advanceTimersByTimeAsync(1_500);

    expect(fetchInboxSnapshot).not.toHaveBeenCalled();
    expect(busPosts).toHaveLength(0);
  });
});
