import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decodeLiveNotifyPayload } from "@/lib/live/live-events";
import { createLivePublisher } from "@/lib/live/live-publish";

describe("createLivePublisher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const sent: string[] = [];
    const publisher = createLivePublisher({
      send: async (payload) => {
        sent.push(payload);
      },
      delayMs: 30,
      untrackedTxDelayMs: 1_500,
      isDisabled: () => false,
    });
    return { sent, publisher };
  }

  it("merges a burst of writes into one notify", async () => {
    const { sent, publisher } = setup();
    publisher.record([{ t: "ticket", u: "u1" }]);
    publisher.record([{ t: "ticket", u: "u1" }, { t: "unit", u: "u1" }]);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(31);
    expect(sent).toHaveLength(1);
    expect(decodeLiveNotifyPayload(sent[0])?.e).toEqual([
      { t: "ticket", u: "u1" },
      { t: "unit", u: "u1" },
    ]);
  });

  it("holds transaction changes until commit", async () => {
    const { sent, publisher } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tx = publisher.runInTransaction(async () => {
      publisher.record([{ t: "ticket", u: "u2" }]);
      await gate;
      return "ok";
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(sent).toHaveLength(0); // not committed yet
    release();
    await expect(tx).resolves.toBe("ok");
    await vi.advanceTimersByTimeAsync(31);
    expect(sent).toHaveLength(1);
  });

  it("drops changes from a rolled-back transaction", async () => {
    const { sent, publisher } = setup();
    await expect(
      publisher.runInTransaction(async () => {
        publisher.record([{ t: "ticket", u: "u3" }]);
        throw new Error("rollback");
      })
    ).rejects.toThrow("rollback");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent).toHaveLength(0);
  });

  it("delays writes from an untracked interactive transaction", async () => {
    const { sent, publisher } = setup();
    publisher.record([{ t: "ticket" }], { untrackedTransaction: true });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(600);
    expect(sent).toHaveLength(1);
  });

  it("sends at most one notify per min interval during a sustained burst", async () => {
    const sent: string[] = [];
    const publisher = createLivePublisher({
      send: async (payload) => {
        sent.push(payload);
      },
      delayMs: 30,
      minIntervalMs: 250,
      isDisabled: () => false,
    });
    for (let i = 0; i < 20; i += 1) {
      publisher.record([{ t: "unit", u: `u${i}` }]);
      await vi.advanceTimersByTimeAsync(50);
    }
    // 1s of writes every 50ms -> ~4-5 notifies, not 20
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.length).toBeLessThanOrEqual(5);
    await vi.advanceTimersByTimeAsync(300);
    const all = sent.flatMap((raw) => JSON.parse(raw).e.map((e: { u: string }) => e.u));
    expect(new Set(all).size).toBe(20); // nothing lost
  });

  it("never throws when sending fails", async () => {
    const onError = vi.fn();
    const publisher = createLivePublisher({
      send: async () => {
        throw new Error("db down");
      },
      isDisabled: () => false,
      onError,
    });
    publisher.record([{ t: "ticket" }]);
    await vi.advanceTimersByTimeAsync(100);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("does nothing when disabled", async () => {
    const send = vi.fn(async () => undefined);
    const publisher = createLivePublisher({ send, isDisabled: () => true });
    publisher.record([{ t: "ticket" }]);
    await vi.advanceTimersByTimeAsync(100);
    expect(send).not.toHaveBeenCalled();
  });
});
