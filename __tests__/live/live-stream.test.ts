import { describe, expect, it } from "vitest";

import type { LiveHub, LiveHubMessage, LiveHubSubscriber } from "@/lib/live/live-hub.server";
import { liveListenerConnectionString } from "@/lib/live/live-hub.server";
import {
  createLiveStreamResponse,
  LIVE_MAX_STREAMS_PER_USER,
  liveStreamCounts,
} from "@/lib/live/live-stream.server";

function fakeHub(listening = true) {
  const subs = new Set<LiveHubSubscriber>();
  const hub = {
    isListening: listening,
    subscribe(sub: LiveHubSubscriber) {
      subs.add(sub);
      return () => subs.delete(sub);
    },
  } as unknown as LiveHub;
  const emit = (message: LiveHubMessage) => {
    for (const sub of subs) sub.onMessage(message);
  };
  return { hub, subs, emit };
}

async function readSome(res: Response, untilIncludes: string): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes(untilIncludes)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  reader.releaseLock();
  return text;
}

describe("createLiveStreamResponse", () => {
  it("sets SSE headers that disable nginx/Cloudflare/Next buffering", () => {
    const { hub } = fakeHub();
    const ctrl = new AbortController();
    const res = createLiveStreamResponse({
      hub,
      viewer: { kind: "staff", userId: "user_a", projectScope: null },
      signal: ctrl.signal,
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    ctrl.abort();
  });

  it("sends ready, then only the viewer's filtered events, and cleans up on abort", async () => {
    const { hub, subs, emit } = fakeHub();
    const ctrl = new AbortController();
    const res = createLiveStreamResponse({
      hub,
      viewer: { kind: "staff", userId: "user_a", projectScope: null },
      signal: ctrl.signal,
    });
    const first = await readSome(res, "event: ready");
    expect(first).toContain("retry: 5000");
    // `v` is the server build (lib/app-version), so old tabs notice a deploy on reconnect.
    expect(first).toContain('event: ready\ndata: {"listening":true,"v":"');

    emit({
      kind: "changes",
      payload: {
        v: 1,
        e: [
          { t: "notification", r: "user_b" },
          { t: "ticket", u: "unit_1", p: "proj_1" },
        ],
      },
    });
    const next = await readSome(res, "event: change");
    expect(next).toContain('event: change\ndata: {"e":[{"t":"ticket","u":"unit_1"}]}');
    expect(next).not.toContain("user_b");
    expect(next).not.toContain("proj_1");

    expect(subs.size).toBe(1);
    ctrl.abort();
    expect(subs.size).toBe(0);
  });

  it("turns a hub resync into a re-read-everything message", async () => {
    const { hub, emit } = fakeHub();
    const ctrl = new AbortController();
    const res = createLiveStreamResponse({ hub, viewer: { kind: "tv" }, signal: ctrl.signal });
    await readSome(res, "event: ready");
    emit({ kind: "resync" });
    expect(await readSome(res, "event: change")).toContain('{"e":[],"all":true}');
    ctrl.abort();
  });

  it("limits streams per user", () => {
    const { hub } = fakeHub();
    const ctrls: AbortController[] = [];
    let last: Response | null = null;
    for (let i = 0; i <= LIVE_MAX_STREAMS_PER_USER; i += 1) {
      const ctrl = new AbortController();
      ctrls.push(ctrl);
      last = createLiveStreamResponse({
        hub,
        viewer: { kind: "staff", userId: "user_many", projectScope: null },
        signal: ctrl.signal,
      });
    }
    expect(last?.status).toBe(429);
    for (const ctrl of ctrls) ctrl.abort();
    expect(liveStreamCounts().total).toBe(0);
  });
});

describe("liveListenerConnectionString", () => {
  it("drops Prisma-only query params", () => {
    expect(
      liveListenerConnectionString("postgresql://u:p@127.0.0.1:5434/db?schema=public&connection_limit=5")
    ).toBe("postgresql://u:p@127.0.0.1:5434/db");
  });
});
