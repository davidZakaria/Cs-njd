import { describe, expect, it, vi } from "vitest";

import type { LiveHub, LiveHubSubscriber } from "@/lib/live/live-hub.server";
import {
  evaluateLiveSessionChange,
  LiveSessionWatch,
  type LiveSessionRow,
} from "@/lib/live/live-session-watch.server";
import { createLiveStreamResponse } from "@/lib/live/live-stream.server";

const row = (over: Partial<LiveSessionRow> = {}): LiveSessionRow => ({
  id: "u1",
  role: "CS_AGENT",
  sessionVersion: 2,
  isActive: true,
  deletedAt: null,
  ...over,
});
const snap = { userId: "u1", role: "CS_AGENT", sessionVersion: 2 };

describe("evaluateLiveSessionChange", () => {
  it("revokes deactivated, deleted, missing or signed-out users", () => {
    expect(evaluateLiveSessionChange(snap, row({ isActive: false }))).toBe("revoked");
    expect(evaluateLiveSessionChange(snap, row({ deletedAt: new Date() }))).toBe("revoked");
    expect(evaluateLiveSessionChange(snap, undefined)).toBe("revoked");
    expect(evaluateLiveSessionChange(snap, row({ sessionVersion: 3 }))).toBe("revoked");
  });
  it("asks for a refresh on a role change, nothing otherwise", () => {
    expect(evaluateLiveSessionChange(snap, row({ role: "MANAGEMENT" }))).toBe("refresh");
    expect(evaluateLiveSessionChange(snap, row())).toBeNull();
  });
});

describe("LiveSessionWatch", () => {
  it("reads every watched user in ONE query per check", async () => {
    const load = vi.fn(async (ids: string[]) => ids.map((id) => row({ id })));
    const watch = new LiveSessionWatch(load, 60_000);
    const stopA = watch.watch({ ...snap, userId: "a" }, vi.fn());
    const stopB = watch.watch({ ...snap, userId: "b" }, vi.fn());
    const stopA2 = watch.watch({ ...snap, userId: "a" }, vi.fn());
    await watch.check();
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][0].sort()).toEqual(["a", "b"]);
    stopA();
    stopB();
    stopA2();
    expect(watch.size).toBe(0);
    await watch.check();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reports a role change once, then stays quiet", async () => {
    let role = "CS_AGENT";
    const watch = new LiveSessionWatch(async () => [row({ role })], 60_000);
    const onChange = vi.fn();
    const stop = watch.watch(snap, onChange);
    role = "MANAGEMENT";
    await watch.check();
    await watch.check();
    expect(onChange.mock.calls).toEqual([["refresh"]]);
    stop();
  });

  it("keeps streams open when the database is briefly unavailable", async () => {
    const watch = new LiveSessionWatch(async () => {
      throw new Error("connection refused");
    }, 60_000);
    const onChange = vi.fn();
    const stop = watch.watch(snap, onChange);
    expect(await watch.check()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("tells the tab and closes the stream when the account is deactivated", async () => {
    let active = true;
    const watch = new LiveSessionWatch(async () => [row({ isActive: active })], 60_000);
    const hub = {
      isListening: true,
      subscribe: (_sub: LiveHubSubscriber) => () => undefined,
    } as unknown as LiveHub;
    const controller = new AbortController();
    const res = createLiveStreamResponse({
      hub,
      viewer: { kind: "staff", userId: "u1", projectScope: null },
      signal: controller.signal,
      sessionWatch: { watch, snapshot: snap },
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (!text.includes("event: ready")) {
      const { value } = await reader.read();
      text += decoder.decode(value);
    }
    active = false;
    await watch.check();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    expect(text).toContain("event: session");
    expect(text).toContain('{"revoked":true}');
    expect(watch.size).toBe(0);
  });
});
