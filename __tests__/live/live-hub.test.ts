import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "pg";

import { LIVE_PG_CHANNEL } from "@/lib/live/live-events";
import { LiveHub, type LiveHubMessage } from "@/lib/live/live-hub.server";

class FakePgClient extends EventEmitter {
  queries: string[] = [];
  async connect() {}
  async query(sql: string) {
    this.queries.push(sql);
    return {};
  }
  async end() {}
}

function setup(lookup = vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, "proj_j"])))) {
  const clients: FakePgClient[] = [];
  const hub = new LiveHub({
    connectionString: () => "postgresql://fake@127.0.0.1:5432/fake",
    lookupProjects: lookup,
    createClient: () => {
      const client = new FakePgClient();
      clients.push(client);
      return client as unknown as Client;
    },
  });
  return { hub, clients, lookup };
}

function notify(client: FakePgClient, payload: unknown) {
  client.emit("notification", { channel: LIVE_PG_CHANNEL, payload: JSON.stringify(payload) });
}

describe("LiveHub", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("LISTENs once per process and fans out to every subscriber", async () => {
    const { hub, clients } = setup();
    const a: LiveHubMessage[] = [];
    const b: LiveHubMessage[] = [];
    hub.subscribe({ needsProjects: false, onMessage: (m) => a.push(m) });
    hub.subscribe({ needsProjects: false, onMessage: (m) => b.push(m) });
    await vi.advanceTimersByTimeAsync(0);
    expect(clients).toHaveLength(1);
    expect(clients[0].queries).toEqual([`LISTEN ${LIVE_PG_CHANNEL}`]);
    expect(hub.isListening).toBe(true);
    // first connect: status only, no resync
    expect(a).toEqual([{ kind: "status", listening: true }]);

    notify(clients[0], { v: 1, e: [{ t: "ticket", u: "unit_1" }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(a.at(-1)).toEqual({ kind: "changes", payload: { v: 1, e: [{ t: "ticket", u: "unit_1" }] } });
    expect(b.at(-1)).toEqual(a.at(-1));
  });

  it("fills in projects only for project-scoped subscribers", async () => {
    const { hub, clients, lookup } = setup();
    const scoped: LiveHubMessage[] = [];
    const plain: LiveHubMessage[] = [];
    hub.subscribe({ needsProjects: true, onMessage: (m) => scoped.push(m) });
    hub.subscribe({ needsProjects: false, onMessage: (m) => plain.push(m) });
    await vi.advanceTimersByTimeAsync(0);
    notify(clients[0], { v: 1, e: [{ t: "ticket", u: "unit_1" }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(plain.at(-1)).toEqual({ kind: "changes", payload: { v: 1, e: [{ t: "ticket", u: "unit_1" }] } });
    expect(scoped.at(-1)).toEqual({
      kind: "changes",
      payload: { v: 1, e: [{ t: "ticket", u: "unit_1", p: "proj_j" }] },
    });
    // cached: a second event for the same unit does not query again
    notify(clients[0], { v: 1, e: [{ t: "unit", u: "unit_1" }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("reconnects with backoff after a drop and asks screens to re-read once", async () => {
    const { hub, clients } = setup();
    const seen: LiveHubMessage[] = [];
    hub.subscribe({ needsProjects: false, onMessage: (m) => seen.push(m) });
    await vi.advanceTimersByTimeAsync(0);
    clients[0].emit("error", new Error("connection reset"));
    expect(hub.isListening).toBe(false);
    expect(seen.at(-1)).toEqual({ kind: "status", listening: false });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(clients).toHaveLength(2);
    expect(hub.isListening).toBe(true);
    expect(seen.slice(-2)).toEqual([{ kind: "status", listening: true }, { kind: "resync" }]);
  });

  it("ignores other channels and malformed payloads", async () => {
    const { hub, clients } = setup();
    const seen: LiveHubMessage[] = [];
    hub.subscribe({ needsProjects: false, onMessage: (m) => seen.push(m) });
    await vi.advanceTimersByTimeAsync(0);
    const before = seen.length;
    clients[0].emit("notification", { channel: "other", payload: "{}" });
    clients[0].emit("notification", { channel: LIVE_PG_CHANNEL, payload: "not json" });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.length).toBe(before);
  });
});
