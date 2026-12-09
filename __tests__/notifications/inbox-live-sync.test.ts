import { describe, expect, it } from "vitest";

import {
  emptyInboxSyncGuard,
  guardAfterAppliedResponse,
  guardAfterMarkRead,
  shouldApplyInboxBusPayload,
  shouldApplyInboxLiveResponse,
} from "@/lib/notifications/inbox-live-sync";

describe("shared inbox stale guard", () => {
  it("rejects local poll responses older than the newest applied request", () => {
    let guard = emptyInboxSyncGuard();
    expect(shouldApplyInboxLiveResponse(1, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 1, "2026-12-09T12:00:01.000Z");
    expect(shouldApplyInboxLiveResponse(1, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(2, guard)).toBe(true);
  });

  it("drops in-flight responses started before mark-as-read", () => {
    let guard = guardAfterMarkRead(emptyInboxSyncGuard(), 4);
    expect(guard.lastMarkReadRequestId).toBe(4);
    expect(shouldApplyInboxLiveResponse(3, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 4, "2026-12-09T12:00:10.000Z");
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(5, guard)).toBe(true);
  });

  it("ignores server clock skew for local responses (ahead and behind)", () => {
    let guard = guardAfterMarkRead(emptyInboxSyncGuard(), 2);
    // Server clock far behind — still applies when request id is fresh.
    expect(shouldApplyInboxLiveResponse(2, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 2, "1990-01-01T00:00:00.000Z");

    guard = guardAfterMarkRead(guard, 4);
    // Server clock far ahead but request id is stale.
    expect(shouldApplyInboxLiveResponse(3, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 4, "2099-06-01T00:00:00.000Z");
    expect(guard.appliedFetchedAt).toBe("2099-06-01T00:00:00.000Z");
  });

  it("orders cross-tab bus snapshots by server fetchedAt only", () => {
    const guard = guardAfterAppliedResponse(
      guardAfterMarkRead(emptyInboxSyncGuard(), 99),
      5,
      "2026-12-09T12:00:10.000Z"
    );
    expect(
      shouldApplyInboxBusPayload({ fetchedAt: "2026-12-09T12:00:09.000Z" }, guard)
    ).toBe(false);
    expect(
      shouldApplyInboxBusPayload({ fetchedAt: "2026-12-09T12:00:11.000Z" }, guard)
    ).toBe(true);
  });
});
