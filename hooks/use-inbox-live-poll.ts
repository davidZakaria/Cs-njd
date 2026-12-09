"use client";

import { useEffect, useRef } from "react";

import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import {
  notifyInboxMarkRead,
  registerInboxLiveSubscriber,
  requestInboxLivePoll,
  unregisterInboxLiveSubscriber,
  updateInboxLiveSubscriberMode,
  type InboxLiveSubscriberMode,
} from "@/lib/notifications/inbox-live-coordinator";
import type { InboxCountsSnapshot } from "@/lib/notifications/inbox-live-sync";

export type UseInboxLivePollOptions = {
  mode?: InboxLiveSubscriberMode;
};

/**
 * Subscribes to the shared inbox live coordinator (one poll loop per tab).
 *
 * - `full` — Notifications page; polls the full inbox snapshot.
 * - `counts` — Sidebar off that page; polls unread counts only.
 * - `listen-only` — Sidebar on the notifications page; reuses the page poll.
 *
 * After a successful mark-as-read server action, call `afterInboxMarkRead()`
 * (not `refresh()`) so the coordinator polls exactly once.
 */
export function useInboxLivePoll(
  locale: string,
  onFullSnapshot: (snapshot: InboxSnapshot) => void,
  options?: UseInboxLivePollOptions & {
    onCounts?: (snapshot: InboxCountsSnapshot) => void;
  }
) {
  const mode = options?.mode ?? "full";
  const onFullRef = useRef(onFullSnapshot);
  const onCountsRef = useRef(
    options?.onCounts ??
      ((counts: InboxCountsSnapshot) => {
        onFullRef.current({
          itemsByTab: { callLogs: [], requestsAndFiles: [] },
          unreadCounts: counts.unreadCounts,
          fetchedAt: counts.fetchedAt,
        });
      })
  );
  const subscriberIdRef = useRef<number | null>(null);
  const modeRef = useRef(mode);

  useEffect(() => {
    onFullRef.current = onFullSnapshot;
  }, [onFullSnapshot]);

  useEffect(() => {
    if (options?.onCounts) {
      onCountsRef.current = options.onCounts;
    }
  }, [options?.onCounts]);

  useEffect(() => {
    modeRef.current = mode;
    if (subscriberIdRef.current !== null) {
      updateInboxLiveSubscriberMode(subscriberIdRef.current, mode);
    }
  }, [mode]);

  useEffect(() => {
    const id = registerInboxLiveSubscriber({
      mode: modeRef.current,
      locale,
      onFullSnapshot: (snapshot) => onFullRef.current(snapshot),
      onCounts: (snapshot) => onCountsRef.current(snapshot),
    });
    subscriberIdRef.current = id;
    return () => {
      unregisterInboxLiveSubscriber(id);
      subscriberIdRef.current = null;
    };
  }, [locale]);

  return {
    refresh: () => requestInboxLivePoll("manual"),
    notifyMarkRead: notifyInboxMarkRead,
    afterInboxMarkRead: notifyInboxMarkRead,
  };
}

/** Single coordinator poll after mark-as-read; do not also call `refresh()`. */
export function afterInboxMarkRead() {
  notifyInboxMarkRead();
}
