"use client";

import { useEffect, useRef } from "react";

import {
  LIVE_REFRESH_INTERVAL_MS,
  shouldRunLiveRefresh,
  type LiveRefreshTrigger,
} from "@/lib/live-refresh/live-refresh";
import {
  ensureUserIdleListeners,
  subscribeUserIdleResume,
} from "@/lib/live-refresh/user-idle";

/**
 * Calls `run` every 15s while the tab is visible, and right away when the window regains
 * focus or the tab becomes visible again. Never overlaps: a call that is still running
 * blocks the next one. For small client-side reads (badges, feeds); whole pages use
 * useLiveRefresh instead.
 */
export function useVisiblePoll(
  run: () => Promise<unknown> | unknown,
  options?: { intervalMs?: number }
) {
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const intervalMs = options?.intervalMs ?? LIVE_REFRESH_INTERVAL_MS;

  useEffect(() => {
    ensureUserIdleListeners();
    let inFlightSince: number | null = null;
    let lastRunAt: number | null = Date.now();

    const attempt = (trigger: LiveRefreshTrigger) => {
      const now = Date.now();
      if (
        !shouldRunLiveRefresh({
          trigger,
          inFlightSince,
          visibilityState: document.visibilityState,
          online: navigator.onLine,
          lastRefreshAt: lastRunAt,
          now,
          busy: false,
        })
      ) {
        return;
      }
      inFlightSince = now;
      lastRunAt = now;
      void Promise.resolve()
        .then(() => runRef.current())
        .catch(() => undefined) // keep the last good data on screen
        .finally(() => {
          inFlightSince = null;
        });
    };

    const timer = window.setInterval(() => attempt("interval"), intervalMs);
    const onFocus = () => attempt("focus");
    const onVisibility = () => {
      if (document.visibilityState === "visible") attempt("visible");
    };
    const unsubscribeIdle = subscribeUserIdleResume(() => attempt("focus"));

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribeIdle();
    };
  }, [intervalMs]);
}
