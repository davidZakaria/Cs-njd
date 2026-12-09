import { describe, expect, it } from "vitest";

import { isNewerSnapshot } from "@/lib/notifications/inbox-live-poll";
import {
  emptyInboxSyncGuard,
  guardAfterAppliedPayload,
  guardAfterMarkRead,
  shouldApplyInboxLivePayload,
} from "@/lib/notifications/inbox-live-sync";

describe("shared inbox stale guard", () => {
  it("rejects payloads older than the newest applied snapshot", () => {
    const guard = emptyInboxSyncGuard();
    expect(
      shouldApplyInboxLivePayload({ fetchedAt: "2026-12-09T12:00:06Z" }, guard)
    ).toBe(true);
    const applied = guardAfterAppliedPayload(guard, "2026-12-09T12:00:06Z");
    expect(
      shouldApplyInboxLivePayload(
        { fetchedAt: "2026-12-09T12:00:05Z" },
        applied
      )
    ).toBe(false);
    expect(isNewerSnapshot({ fetchedAt: "2026-12-09T12:00:05Z" }, "2026-12-09T12:00:06Z")).toBe(
      false
    );
  });

  it("drops snapshots fetched before the last mark-as-read", () => {
    let guard = guardAfterMarkRead(emptyInboxSyncGuard(), 1_700_000_000_000);
    expect(
      shouldApplyInboxLivePayload(
        { fetchedAt: new Date(1_699_999_000_000).toISOString() },
        guard
      )
    ).toBe(false);
    expect(
      shouldApplyInboxLivePayload(
        { fetchedAt: new Date(1_700_000_500_000).toISOString() },
        guard
      )
    ).toBe(true);
    guard = guardAfterAppliedPayload(
      guard,
      new Date(1_700_000_500_000).toISOString()
    );
    expect(guard.lastMarkReadAtMs).toBeNull();
  });
});
