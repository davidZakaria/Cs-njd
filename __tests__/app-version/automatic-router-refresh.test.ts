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