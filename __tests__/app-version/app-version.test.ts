import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  APP_VERSION_HEADER,
  AUTO_RELOAD_IDLE_MS,
  inspectResponse,
  isDifferentVersion,
  isServerActionRequest,
  RELOAD_LOOP_GUARD_MS,
  shouldAutoReload,
  shouldCheckVersion,
  VERSION_CHECK_MIN_GAP_MS,
} from "@/lib/app-version/app-version";

function headers(values: Record<string, string>) {
  const lower = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k.toLowerCase(), v])
  );
  return { get: (name: string) => lower[name.toLowerCase()] ?? null };
}

describe("isDifferentVersion", () => {
  it("flags a different real build", () => {
    expect(isDifferentVersion("abc-2", "abc-1")).toBe(true);
  });
  it("ignores the same build, missing values and dev builds", () => {
    expect(isDifferentVersion("abc-1", "abc-1")).toBe(false);
    expect(isDifferentVersion(" abc-1 ", "abc-1")).toBe(false);
    expect(isDifferentVersion(null, "abc-1")).toBe(false);
    expect(isDifferentVersion("", "abc-1")).toBe(false);
    expect(isDifferentVersion("dev", "abc-1")).toBe(false);
    expect(isDifferentVersion("abc-2", "dev")).toBe(false);
  });
});

describe("shouldAutoReload", () => {
  const now = 10_000_000;
  const base = {
    reason: "version" as const,
    busy: false,
    hidden: false,
    idleMs: 0,
    online: true,
    lastAutoReloadAt: null,
    now,
  };

  it("waits while the user is active on a visible tab", () => {
    expect(shouldAutoReload(base)).toBe(false);
  });
  it("reloads a hidden tab", () => {
    expect(shouldAutoReload({ ...base, hidden: true })).toBe(true);
  });
  it("reloads a visible tab nobody has touched for a while", () => {
    expect(shouldAutoReload({ ...base, idleMs: AUTO_RELOAD_IDLE_MS - 1 })).toBe(false);
    expect(shouldAutoReload({ ...base, idleMs: AUTO_RELOAD_IDLE_MS })).toBe(true);
  });
  it("never reloads over unsaved input or an open dialog", () => {
    expect(shouldAutoReload({ ...base, hidden: true, busy: true })).toBe(false);
    expect(shouldAutoReload({ ...base, kiosk: true, busy: true })).toBe(false);
  });
  it("never reloads offline", () => {
    expect(shouldAutoReload({ ...base, hidden: true, online: false })).toBe(false);
  });
  it("leaves an action failure on screen for the user", () => {
    expect(
      shouldAutoReload({ ...base, reason: "action", hidden: true, idleMs: AUTO_RELOAD_IDLE_MS })
    ).toBe(false);
  });
  it("kiosk screens reload as soon as they are free", () => {
    expect(shouldAutoReload({ ...base, kiosk: true })).toBe(true);
  });
  it("guards against a reload loop", () => {
    expect(
      shouldAutoReload({ ...base, hidden: true, lastAutoReloadAt: now - RELOAD_LOOP_GUARD_MS + 1 })
    ).toBe(false);
    expect(
      shouldAutoReload({ ...base, hidden: true, lastAutoReloadAt: now - RELOAD_LOOP_GUARD_MS })
    ).toBe(true);
  });
});

describe("shouldCheckVersion", () => {
  it("throttles focus checks but allows the forced background poll", () => {
    const now = 1_000_000;
    const input = { lastCheckAt: now - 1_000, now, visible: true, online: true };
    expect(shouldCheckVersion(input)).toBe(false);
    expect(shouldCheckVersion({ ...input, force: true })).toBe(true);
    expect(
      shouldCheckVersion({ ...input, lastCheckAt: now - VERSION_CHECK_MIN_GAP_MS })
    ).toBe(true);
    expect(shouldCheckVersion({ ...input, lastCheckAt: null })).toBe(true);
  });
  it("skips hidden or offline tabs", () => {
    expect(shouldCheckVersion({ lastCheckAt: null, now: 1, visible: false, online: true })).toBe(false);
    expect(shouldCheckVersion({ lastCheckAt: null, now: 1, visible: true, online: false })).toBe(false);
  });
});

describe("inspectResponse / isServerActionRequest", () => {
  it("reads the version header", () => {
    expect(
      inspectResponse({
        isServerAction: false,
        headers: headers({ [APP_VERSION_HEADER]: "v2" }),
        status: 200,
      })
    ).toEqual({ version: "v2", actionNotFound: false });
  });
  it("detects Next's action-not-found marker only on server-action requests", () => {
    const h = headers({ "x-nextjs-action-not-found": "1" });
    expect(inspectResponse({ isServerAction: true, headers: h, status: 404 }).actionNotFound).toBe(true);
    expect(inspectResponse({ isServerAction: false, headers: h, status: 404 }).actionNotFound).toBe(false);
  });
  it("recognises the Next-Action request header in every shape fetch accepts", () => {
    expect(isServerActionRequest("", { headers: { "Next-Action": "abc" } })).toBe(true);
    expect(isServerActionRequest("", { headers: [["next-action", "abc"]] })).toBe(true);
    expect(isServerActionRequest("", { headers: new Headers({ "Next-Action": "abc" }) })).toBe(true);
    expect(isServerActionRequest("", { headers: { Accept: "text/x-component" } })).toBe(false);
    expect(isServerActionRequest("/api/x", null)).toBe(false);
  });
});

describe("version-client store + fetch watch", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalDocument = (globalThis as { document?: unknown }).document;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "build-1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    (globalThis as { window?: unknown }).window = originalWindow;
    (globalThis as { document?: unknown }).document = originalDocument;
    globalThis.fetch = originalFetch;
  });

  it("reports a newer server build seen on any same-origin response", async () => {
    const responses: Response[] = [];
    const fakeWindow = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
      fetch: vi.fn(async () => {
        const res = new Response("{}", { headers: { [APP_VERSION_HEADER]: "build-2" } });
        responses.push(res);
        return res;
      }),
    };
    (globalThis as { window?: unknown }).window = fakeWindow;
    const client = await import("@/lib/app-version/version-client");
    const seen: Array<string | null> = [];
    client.subscribeUpdateState((s) => seen.push(s.reason));
    client.installFetchVersionWatch();
    await (fakeWindow.fetch as unknown as typeof fetch)("/api/notifications/inbox");
    expect(client.getUpdateState()).toMatchObject({ reason: "version", serverVersion: "build-2" });
    expect(seen).toEqual(["version"]);
  });

  it("ignores cross-origin responses and the same build", async () => {
    let header = "build-1";
    const fakeWindow = {
      location: { href: "https://app.test/en/cases", origin: "https://app.test" },
      fetch: vi.fn(async () => new Response("{}", { headers: { [APP_VERSION_HEADER]: header } })),
    };
    (globalThis as { window?: unknown }).window = fakeWindow;
    const client = await import("@/lib/app-version/version-client");
    client.installFetchVersionWatch();
    const f = fakeWindow.fetch as unknown as typeof fetch;
    await f("/api/x");
    header = "build-9";
    await f("https://elsewhere.test/x");
    expect(client.getUpdateState().reason).toBeNull();
  });

  it("turns a server action that no longer exists into the 'action' notice", async () => {
    const fakeWindow = {
      location: { href: "https://app.test/en/units/u1", origin: "https://app.test" },
      fetch: vi.fn(
        async () =>
          new Response("", {
            status: 404,
            headers: { "x-nextjs-action-not-found": "1", [APP_VERSION_HEADER]: "build-2" },
          })
      ),
    };
    (globalThis as { window?: unknown }).window = fakeWindow;
    const client = await import("@/lib/app-version/version-client");
    client.installFetchVersionWatch();
    await (fakeWindow.fetch as unknown as typeof fetch)("", {
      method: "POST",
      headers: { "Next-Action": "7f00deadbeef" },
    });
    expect(client.getUpdateState()).toMatchObject({ reason: "action", serverVersion: "build-2" });
  });

  it("checkServerVersion times out a hung /api/version so in-flight checks clear", async () => {
    const abortController = new AbortController();
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(abortController.signal);
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const client = await import("@/lib/app-version/version-client");
    client.resetUpdateStateForTests();
    const pending = client.checkServerVersion({ force: true });
    abortController.abort();
    await expect(pending).resolves.toEqual({ success: false });
    fetchMock.mockImplementation(async () => Response.json({ v: "build-after-timeout" }));
    await client.checkServerVersion({ force: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    timeoutSpy.mockRestore();
  });

  it("checkServerVersion reads /api/version and is throttled", async () => {
    const fetchMock = vi.fn(async () => Response.json({ v: "build-3" }));
    (globalThis as { window?: unknown }).window = {
      location: { href: "https://app.test/", origin: "https://app.test" },
    };
    (globalThis as { document?: unknown }).document = { visibilityState: "visible" };
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const client = await import("@/lib/app-version/version-client");
    await client.checkServerVersion();
    await client.checkServerVersion();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(client.getUpdateState()).toMatchObject({ reason: "version", serverVersion: "build-3" });
  });

  it("a background poll hitting a missing action only marks the tab out of date", async () => {
    const fakeWindow = {
      location: { href: "https://app.test/en/notifications", origin: "https://app.test" },
      fetch: vi.fn(
        async () =>
          new Response("", { status: 404, headers: { "x-nextjs-action-not-found": "1" } })
      ),
    };
    (globalThis as { window?: unknown }).window = fakeWindow;
    const idle = await import("@/lib/live-refresh/user-idle");
    const client = await import("@/lib/app-version/version-client");
    idle.resetUserIdleForTests(Date.now() - client.ACTION_USER_WINDOW_MS - 1_000);
    client.installFetchVersionWatch();
    const post = () =>
      (fakeWindow.fetch as unknown as typeof fetch)("", {
        method: "POST",
        headers: { "Next-Action": "7f00deadbeef" },
      });
    await post();
    // "version" may auto-reload when safe; "action" (user's own change failed) never does.
    expect(client.getUpdateState().reason).toBe("version");
    idle.touchUserActivity();
    await post();
    expect(client.getUpdateState().reason).toBe("action");
    // once the user's own action failed, later background failures keep that notice
    idle.resetUserIdleForTests(Date.now() - client.ACTION_USER_WINDOW_MS - 1_000);
    await post();
    expect(client.getUpdateState().reason).toBe("action");
  });
});
