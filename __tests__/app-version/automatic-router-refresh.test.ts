import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  shouldBlockAutomaticRouterRefresh,
} from "@/lib/app-version/automatic-router-refresh";
import { shouldRunLiveRefresh } from "@/lib/live-refresh/live-refresh";

describe("shouldBlockAutomaticRouterRefresh", () => {
  it("blocks while an update is known", () => {
    expect(shouldBlockAutomaticRouterRefresh(true)).toBe(true);
    expect(shouldBlockAutomaticRouterRefresh(false)).toBe(false);
  });
});

describe("canRunAutomaticRouterRefresh", () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "build-1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    globalThis.fetch = originalFetch;
    (globalThis as { window?: unknown }).window = originalWindow;
  });

  it("skips refresh once a newer build is already known", async () => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
    };
    const client = await import("@/lib/app-version/version-client");
    client.reportServerVersion("build-2");
    const { canRunAutomaticRouterRefresh } = await import(
      "@/lib/app-version/automatic-router-refresh"
    );
    expect(await canRunAutomaticRouterRefresh()).toBe(false);
  });

  it("allows refresh when the version check matches this bundle", async () => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    globalThis.fetch = vi.fn(async () => Response.json({ v: "build-1" })) as typeof fetch;
    const { canRunAutomaticRouterRefresh } = await import(
      "@/lib/app-version/automatic-router-refresh"
    );
    const client = await import("@/lib/app-version/version-client");
    client.resetUpdateStateForTests();
    expect(await canRunAutomaticRouterRefresh()).toBe(true);
    expect(client.getUpdateState().reason).toBeNull();
    expect(client.getLastVersionCheckAt()).not.toBeNull();
  });

  it("skips one refresh on a failed check without marking the check as fresh", async () => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    globalThis.fetch = vi.fn(async () => Response.error()) as typeof fetch;
    const client = await import("@/lib/app-version/version-client");
    client.resetUpdateStateForTests();
    const { canRunAutomaticRouterRefresh } = await import(
      "@/lib/app-version/automatic-router-refresh"
    );
    expect(await canRunAutomaticRouterRefresh()).toBe(false);
    expect(client.getLastVersionCheckAt()).toBeNull();
  });

  it("resumes refresh after a later successful version check", async () => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ v: "build-1" }));
    globalThis.fetch = fetchMock as typeof fetch;
    const client = await import("@/lib/app-version/version-client");
    client.resetUpdateStateForTests();
    const { canRunAutomaticRouterRefresh } = await import(
      "@/lib/app-version/automatic-router-refresh"
    );
    expect(await canRunAutomaticRouterRefresh()).toBe(false);
    expect(await canRunAutomaticRouterRefresh()).toBe(true);
    expect(client.getLastVersionCheckAt()).not.toBeNull();
  });

  it("awaits a single in-flight version check for concurrent callers", async () => {
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    globalThis.fetch = fetchMock as typeof fetch;
    const client = await import("@/lib/app-version/version-client");
    client.resetUpdateStateForTests();
    const { canRunAutomaticRouterRefresh } = await import(
      "@/lib/app-version/automatic-router-refresh"
    );
    const first = canRunAutomaticRouterRefresh();
    const second = canRunAutomaticRouterRefresh();
    resolveFetch(Response.json({ v: "build-1" }));
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("live refresh would run but router.refresh is gated when update is pending", async () => {
    const now = 1_000_000;
    const liveOk = shouldRunLiveRefresh({
      trigger: "interval",
      inFlightSince: null,
      visibilityState: "visible",
      online: true,
      lastRefreshAt: null,
      now,
      busy: false,
      liveHealthy: true,
    });
    expect(liveOk).toBe(true);
    expect(shouldBlockAutomaticRouterRefresh(true)).toBe(true);
  });
});
