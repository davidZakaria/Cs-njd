import { describe, expect, it } from "vitest";

import {
  emptyInboxSyncGuard,
  guardAfterAppliedResponse,
  guardAfterMarkRead,
  isReplayableLocalAcceptedRequest,
  shouldApplyInboxLiveResponse,
} from "@/lib/notifications/inbox-live-sync";

describe("shared inbox stale guard", () => {
  it("rejects local poll responses older than the newest applied request", () => {
    let guard = emptyInboxSyncGuard();
    expect(shouldApplyInboxLiveResponse(1, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 1);
    expect(shouldApplyInboxLiveResponse(1, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(2, guard)).toBe(true);
  });

  it("drops in-flight responses started before mark-as-read", () => {
    let guard = guardAfterMarkRead(emptyInboxSyncGuard(), 4);
    expect(guard.lastMarkReadRequestId).toBe(4);
    expect(shouldApplyInboxLiveResponse(3, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 4);
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(5, guard)).toBe(true);
  });

  it("ignores server clock skew for local responses (ahead and behind)", () => {
    let guard = guardAfterMarkRead(emptyInboxSyncGuard(), 2);
    expect(shouldApplyInboxLiveResponse(2, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 2);

    guard = guardAfterMarkRead(guard, 4);
    expect(shouldApplyInboxLiveResponse(3, guard)).toBe(false);
    expect(shouldApplyInboxLiveResponse(4, guard)).toBe(true);
    guard = guardAfterAppliedResponse(guard, 4);
    expect(isReplayableLocalAcceptedRequest(4, guard)).toBe(true);
    expect(isReplayableLocalAcceptedRequest(3, guard)).toBe(false);
  });

  it("does not replay after mark-as-read until a newer request is applied", () => {
    let guard = guardAfterAppliedResponse(emptyInboxSyncGuard(), 2);
    expect(isReplayableLocalAcceptedRequest(2, guard)).toBe(true);
    guard = guardAfterMarkRead(guard, 3);
    expect(isReplayableLocalAcceptedRequest(2, guard)).toBe(false);
    guard = guardAfterAppliedResponse(guard, 5);
    expect(isReplayableLocalAcceptedRequest(5, guard)).toBe(true);
  });
});
