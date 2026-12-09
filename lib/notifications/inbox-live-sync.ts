import type { InboxUnreadCounts } from "@/lib/notifications/inbox-read";

export const INBOX_LIVE_BROADCAST_CHANNEL = "njd-inbox-live-v1";

/** Invalidate-only bus: no snapshot payloads cross tabs. */
export type InboxLiveBusMessage =
  | { type: "mark-read"; sourceTabId: string }
  | { type: "invalidate"; sourceTabId: string };

/**
 * Client-side ordering for inbox poll responses. Uses monotonic request ids in
 * each tab only — never compared to server timestamps.
 */
export type InboxSyncGuardState = {
  lastAppliedRequestId: number;
  lastMarkReadRequestId: number;
};

export const emptyInboxSyncGuard = (): InboxSyncGuardState => ({
  lastAppliedRequestId: 0,
  lastMarkReadRequestId: 0,
});

export type InboxCountsSnapshot = {
  unreadCounts: InboxUnreadCounts;
  fetchedAt: string;
};

/** Apply a response from a poll started in this tab. */
export function shouldApplyInboxLiveResponse(
  requestId: number,
  guard: InboxSyncGuardState
): boolean {
  if (requestId <= guard.lastAppliedRequestId) return false;
  if (requestId < guard.lastMarkReadRequestId) return false;
  return true;
}

export function guardAfterAppliedResponse(
  guard: InboxSyncGuardState,
  requestId: number
): InboxSyncGuardState {
  return {
    lastAppliedRequestId: requestId,
    lastMarkReadRequestId: guard.lastMarkReadRequestId,
  };
}

/**
 * Invalidate in-flight poll responses. `nextRequestId` is the id the next poll
 * would receive (i.e. one past the newest started request).
 */
export function guardAfterMarkRead(
  guard: InboxSyncGuardState,
  nextRequestId: number
): InboxSyncGuardState {
  return {
    ...guard,
    lastMarkReadRequestId: Math.max(guard.lastMarkReadRequestId, nextRequestId),
  };
}

/** Whether a locally accepted poll snapshot can be replayed to a new subscriber. */
export function isReplayableLocalAcceptedRequest(
  requestId: number,
  guard: InboxSyncGuardState
): boolean {
  return (
    requestId === guard.lastAppliedRequestId &&
    requestId >= guard.lastMarkReadRequestId
  );
}
