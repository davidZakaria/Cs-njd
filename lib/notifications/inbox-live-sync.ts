import type { InboxSnapshot, InboxUnreadCounts } from "@/lib/notifications/inbox-read";
import { isNewerSnapshot } from "@/lib/notifications/inbox-live-poll";

export const INBOX_LIVE_BROADCAST_CHANNEL = "njd-inbox-live-v1";
export const INBOX_LIVE_WINDOW_EVENT = "njd-inbox-live";

/**
 * Client-side ordering for inbox poll responses. Uses monotonic request ids from
 * the local tab only — never compared to server fetchedAt timestamps.
 */
export type InboxSyncGuardState = {
  lastAppliedRequestId: number;
  lastMarkReadRequestId: number;
  /** Server fetchedAt of the last applied payload (bus ordering only). */
  appliedFetchedAt: string | null;
};

export const emptyInboxSyncGuard = (): InboxSyncGuardState => ({
  lastAppliedRequestId: 0,
  lastMarkReadRequestId: 0,
  appliedFetchedAt: null,
});

export type InboxCountsSnapshot = {
  unreadCounts: InboxUnreadCounts;
  fetchedAt: string;
};

export type InboxLiveBusMessage =
  | { type: "full-snapshot"; snapshot: InboxSnapshot }
  | { type: "counts-snapshot"; snapshot: InboxCountsSnapshot }
  | { type: "mark-read" }
  | { type: "poll-now" };

/** Apply a response from a poll started in this tab. */
export function shouldApplyInboxLiveResponse(
  requestId: number,
  guard: InboxSyncGuardState
): boolean {
  if (requestId <= guard.lastAppliedRequestId) return false;
  if (requestId < guard.lastMarkReadRequestId) return false;
  return true;
}

/** Apply a snapshot received from another tab (no wall-clock mark-read check). */
export function shouldApplyInboxBusPayload(
  incoming: { fetchedAt: string },
  guard: InboxSyncGuardState
): boolean {
  return isNewerSnapshot(incoming, guard.appliedFetchedAt);
}

export function guardAfterAppliedResponse(
  guard: InboxSyncGuardState,
  requestId: number,
  fetchedAt: string
): InboxSyncGuardState {
  return {
    lastAppliedRequestId: requestId,
    lastMarkReadRequestId: guard.lastMarkReadRequestId,
    appliedFetchedAt: fetchedAt,
  };
}

export function guardAfterAppliedBusPayload(
  guard: InboxSyncGuardState,
  fetchedAt: string
): InboxSyncGuardState {
  return {
    ...guard,
    appliedFetchedAt: fetchedAt,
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
