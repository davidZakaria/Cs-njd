import type { InboxSnapshot, InboxUnreadCounts } from "@/lib/notifications/inbox-read";
import { isNewerSnapshot } from "@/lib/notifications/inbox-live-poll";

export const INBOX_LIVE_BROADCAST_CHANNEL = "njd-inbox-live-v1";
export const INBOX_LIVE_WINDOW_EVENT = "njd-inbox-live";

export type InboxSyncGuardState = {
  appliedFetchedAt: string | null;
  lastMarkReadAtMs: number | null;
};

export const emptyInboxSyncGuard = (): InboxSyncGuardState => ({
  appliedFetchedAt: null,
  lastMarkReadAtMs: null,
});

export type InboxCountsSnapshot = {
  unreadCounts: InboxUnreadCounts;
  fetchedAt: string;
};

export type InboxLiveBusMessage =
  | { type: "full-snapshot"; snapshot: InboxSnapshot }
  | { type: "counts-snapshot"; snapshot: InboxCountsSnapshot }
  | { type: "mark-read"; atMs: number }
  | { type: "poll-now" };

/** Shared across hook instances in every tab. */
export function shouldApplyInboxLivePayload(
  incoming: { fetchedAt: string },
  guard: InboxSyncGuardState
): boolean {
  if (!isNewerSnapshot(incoming, guard.appliedFetchedAt)) {
    return false;
  }
  if (guard.lastMarkReadAtMs !== null) {
    const fetchedMs = Date.parse(incoming.fetchedAt);
    if (
      !Number.isNaN(fetchedMs) &&
      fetchedMs < guard.lastMarkReadAtMs
    ) {
      return false;
    }
  }
  return true;
}

export function guardAfterAppliedPayload(
  guard: InboxSyncGuardState,
  fetchedAt: string
): InboxSyncGuardState {
  const fetchedMs = Date.parse(fetchedAt);
  const clearMarkRead =
    guard.lastMarkReadAtMs !== null &&
    !Number.isNaN(fetchedMs) &&
    fetchedMs >= guard.lastMarkReadAtMs;
  return {
    appliedFetchedAt: fetchedAt,
    lastMarkReadAtMs: clearMarkRead ? null : guard.lastMarkReadAtMs,
  };
}

export function guardAfterMarkRead(
  guard: InboxSyncGuardState,
  atMs: number
): InboxSyncGuardState {
  const next =
    guard.lastMarkReadAtMs === null
      ? atMs
      : Math.max(guard.lastMarkReadAtMs, atMs);
  return { ...guard, lastMarkReadAtMs: next };
}

export function mergeSharedInboxGuard(
  local: InboxSyncGuardState,
  remote: InboxSyncGuardState
): InboxSyncGuardState {
  let appliedFetchedAt = local.appliedFetchedAt;
  if (remote.appliedFetchedAt) {
    if (
      !appliedFetchedAt ||
      isNewerSnapshot(
        { fetchedAt: remote.appliedFetchedAt },
        appliedFetchedAt
      )
    ) {
      appliedFetchedAt = remote.appliedFetchedAt;
    }
  }
  const lastMarkReadAtMs =
    local.lastMarkReadAtMs === null
      ? remote.lastMarkReadAtMs
      : remote.lastMarkReadAtMs === null
        ? local.lastMarkReadAtMs
        : Math.max(local.lastMarkReadAtMs, remote.lastMarkReadAtMs);
  return { appliedFetchedAt, lastMarkReadAtMs };
}
