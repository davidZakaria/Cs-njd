import { describe, expect, it } from "vitest";

import {
  LIVE_EVENT_DEBOUNCE_MS,
  LIVE_EVENT_JITTER_MS,
  LIVE_SAFETY_NET_INTERVAL_MS,
  liveEventDelayMs,
  liveMessageAffectsPath,
  liveMessageHasTopic,
  liveReconnectDelayMs,
  parseLiveClientMessage,
  skipIntervalForLive,
} from "@/lib/live/live-client";
import { shouldRunLiveRefresh } from "@/lib/live-refresh/live-refresh";

describe("liveReconnectDelayMs", () => {
  it("backs off exponentially with jitter, capped at 30s", () => {
    expect(liveReconnectDelayMs(0, 1)).toBe(1_000);
    expect(liveReconnectDelayMs(3, 1)).toBe(8_000);
    expect(liveReconnectDelayMs(20, 1)).toBe(30_000);
    expect(liveReconnectDelayMs(20, 0)).toBe(15_000);
  });
});

describe("liveEventDelayMs", () => {
  it("stays within debounce + jitter (well under 2s)", () => {
    expect(liveEventDelayMs(0)).toBe(LIVE_EVENT_DEBOUNCE_MS);
    expect(liveEventDelayMs(1)).toBe(LIVE_EVENT_DEBOUNCE_MS + LIVE_EVENT_JITTER_MS);
    expect(LIVE_EVENT_DEBOUNCE_MS + LIVE_EVENT_JITTER_MS).toBeLessThanOrEqual(1_000);
  });
});

describe("parseLiveClientMessage", () => {
  it("parses valid messages and rejects junk", () => {
    expect(parseLiveClientMessage('{"e":[{"t":"ticket","u":"u1"}]}')).toEqual({
      e: [{ t: "ticket", u: "u1" }],
    });
    expect(parseLiveClientMessage('{"e":[],"all":true}')).toEqual({ e: [], all: true });
    expect(parseLiveClientMessage("nope")).toBeNull();
    expect(parseLiveClientMessage('{"x":1}')).toBeNull();
  });
});

describe("liveMessageHasTopic", () => {
  it("matches topics or resync", () => {
    expect(liveMessageHasTopic({ e: [{ t: "ticket" }] }, ["ticket"])).toBe(true);
    expect(liveMessageHasTopic({ e: [{ t: "unit" }] }, ["notification"])).toBe(false);
    expect(liveMessageHasTopic({ e: [], all: true }, ["notification"])).toBe(true);
  });
});

describe("liveMessageAffectsPath", () => {
  it("re-reads list pages for any non-notification change", () => {
    expect(liveMessageAffectsPath("/en/cases", { e: [{ t: "ticket", u: "u1" }] })).toBe(true);
    expect(liveMessageAffectsPath("/ar/units", { e: [{ t: "client" }] })).toBe(true);
  });

  it("ignores notification-only messages (the inbox and bell handle those)", () => {
    expect(liveMessageAffectsPath("/en/dashboard", { e: [{ t: "notification" }] })).toBe(false);
  });

  it("only re-reads a unit page for that unit, or for changes without a unit", () => {
    expect(liveMessageAffectsPath("/en/units/u1", { e: [{ t: "ticket", u: "u2" }] })).toBe(false);
    expect(liveMessageAffectsPath("/en/units/u1", { e: [{ t: "ticket", u: "u1" }] })).toBe(true);
    expect(liveMessageAffectsPath("/ar/operations/units/u1", { e: [{ t: "client" }] })).toBe(true);
    expect(liveMessageAffectsPath("/ar/engineering/units/u1/", { e: [{ t: "unit", u: "u9" }] })).toBe(false);
  });

  it("re-reads on resync", () => {
    expect(liveMessageAffectsPath("/en/units/u1", { e: [], all: true })).toBe(true);
  });
});

describe("safety-net polling while live is healthy", () => {
  it("skips interval ticks for 60s after a read when healthy", () => {
    expect(skipIntervalForLive({ liveHealthy: true, lastRunAt: 0, now: 30_000 })).toBe(true);
    expect(
      skipIntervalForLive({ liveHealthy: true, lastRunAt: 0, now: LIVE_SAFETY_NET_INTERVAL_MS })
    ).toBe(false);
    expect(skipIntervalForLive({ liveHealthy: false, lastRunAt: 0, now: 30_000 })).toBe(false);
  });

  it("is applied by shouldRunLiveRefresh for interval ticks only", () => {
    const base = {
      inFlightSince: null,
      visibilityState: "visible",
      online: true,
      lastRefreshAt: 0,
      now: 20_000,
      busy: false,
      liveHealthy: true,
    };
    expect(shouldRunLiveRefresh({ ...base, trigger: "interval" })).toBe(false);
    expect(shouldRunLiveRefresh({ ...base, trigger: "live" })).toBe(true);
    expect(shouldRunLiveRefresh({ ...base, trigger: "interval", liveHealthy: false })).toBe(true);
  });

  it("keeps the busy guard and min gap for live refreshes", () => {
    const base = {
      trigger: "live" as const,
      inFlightSince: null,
      visibilityState: "visible",
      online: true,
      lastRefreshAt: 10_000,
      now: 10_500,
      busy: false,
    };
    expect(shouldRunLiveRefresh(base)).toBe(false); // < 3s since last refresh
    expect(shouldRunLiveRefresh({ ...base, now: 12_900 })).toBe(false);
    expect(shouldRunLiveRefresh({ ...base, now: 13_100 })).toBe(true);
    expect(shouldRunLiveRefresh({ ...base, now: 13_100, busy: true })).toBe(false);
    expect(shouldRunLiveRefresh({ ...base, now: 13_100, visibilityState: "hidden" })).toBe(false);
  });
});
