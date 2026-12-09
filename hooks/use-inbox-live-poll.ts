"use client";

import { useCallback, useEffect, useRef } from "react";

import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import {
  fetchInboxSnapshot,
  INBOX_LIVE_POLL_INTERVAL_MS,
  isNewerSnapshot,
  shouldRunInboxPoll,
  type InboxPollTrigger,
} from "@/lib/notifications/inbox-live-poll";

/**
 * Keeps the Notifications inbox (and sidebar badge) live.
 *
 * - Re-reads GET /api/notifications/inbox every 15s while the tab is visible.
 * - Re-reads immediately when the window regains focus or the tab becomes
 *   visible again, and once on mount.
 * - On any failure (network, 401, 5xx) keeps the last good data on screen.
 *
 * Modelled on components/tv/use-tv-stats-poll.ts.
 */
export function useInboxLivePoll(
  locale: string,
  onSnapshot: (snapshot: InboxSnapshot) => void,
  options?: { intervalMs?: number }
) {
  const inFlight = useRef(false);
  const lastSuccessAt = useRef<number | null>(null);
  const appliedFetchedAt = useRef<string | null>(null);
  const rerunManual = useRef(false);
  const pollRef = useRef<((trigger: InboxPollTrigger) => Promise<void>) | null>(
    null
  );
  const onSnapshotRef = useRef(onSnapshot);
  useEffect(() => {
    onSnapshotRef.current = onSnapshot;
  }, [onSnapshot]);
  const intervalMs = options?.intervalMs ?? INBOX_LIVE_POLL_INTERVAL_MS;

  const poll = useCallback(
    async (trigger: InboxPollTrigger) => {
      const visibilityState =
        typeof document === "undefined" ? "visible" : document.visibilityState;
      if (trigger === "manual" && inFlight.current) {
        // e.g. mark-as-read finished while a poll was running: re-read after it.
        rerunManual.current = true;
        return;
      }
      if (
        !shouldRunInboxPoll({
          trigger,
          inFlight: inFlight.current,
          visibilityState,
          lastSuccessAt: lastSuccessAt.current,
          now: Date.now(),
        })
      ) {
        return;
      }
      inFlight.current = true;
      try {
        const result = await fetchInboxSnapshot(locale);
        if (!result.ok) return; // keep last good data
        lastSuccessAt.current = Date.now();
        if (!isNewerSnapshot(result.snapshot, appliedFetchedAt.current)) return;
        appliedFetchedAt.current = result.snapshot.fetchedAt;
        onSnapshotRef.current(result.snapshot);
      } finally {
        inFlight.current = false;
        if (rerunManual.current) {
          rerunManual.current = false;
          void pollRef.current?.("manual");
        }
      }
    },
    [locale]
  );

  useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  useEffect(() => {
    void poll("mount");
    const timer = window.setInterval(() => {
      void poll("interval");
    }, intervalMs);

    const onFocus = () => {
      void poll("focus");
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void poll("visible");
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [poll, intervalMs]);

  // Manual refresh (after mark-as-read): skips the focus burst guard.
  return { refresh: () => poll("manual") };
}