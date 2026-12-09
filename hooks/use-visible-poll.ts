"use client";

import { useEffect, useRef } from "react";

import { useLiveEvents } from "@/hooks/use-live-events";
import {
  liveEventDelayMs,
  liveMessageHasTopic,
  STAFF_LIVE_STREAM_URL,
} from "@/lib/live/live-client";
import type { LiveTopic } from "@/lib/live/live-events";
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
 *
 * With `liveTopics`, it also runs about a second after the live stream reports a change
 * in one of those topics, and the 15s timer becomes a 60s safety net while the stream is
 * healthy.
 */
export function useVisiblePoll(
  run: () => Promise<unknown> | unknown,
  options?: { intervalMs?: number; liveTopics?: readonly LiveTopic[] }
) {
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const intervalMs = options?.intervalMs ?? LIVE_REFRESH_INTERVAL_MS;
  const liveTopicsKey = options?.liveTopics?.join(",") ?? "";
  const liveTopicsRef = useRef(options?.liveTopics ?? []);
  useEffect(() => {
    liveTopicsRef.current = options?.liveTopics ?? [];
  }, [options?.liveTopics]);

  const liveHealthyRef = useRef(false);
  const attemptRef = useRef<(trigger: LiveRefreshTrigger) => void>(() => undefined);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const liveHealthy = useLiveEvents(liveTopicsKey ? STAFF_LIVE_STREAM_URL : null, (message) => {
    if (!liveMessageHasTopic(message, liveTopicsRef.current)) return;
    if (liveTimer.current !== null) return;
    liveTimer.current = setTimeout(() => {
      liveTimer.current = null;
      attemptRef.current("live");
    }, liveEventDelayMs());
  });
  useEffect(() => {
    liveHealthyRef.current = liveHealthy;
  }, [liveHealthy]);

  useEffect(() => {
    ensureUserIdleListeners();
    let inFlightSince: number | null = null;
    let lastRunAt: number | null = Date.now();
    let rerun = false;

    const attempt = (trigger: LiveRefreshTrigger) => {
      const now = Date.now();
      if (trigger === "live" && inFlightSince !== null) {
        rerun = true;
        return;
      }
      if (
        !shouldRunLiveRefresh({
          trigger,
          inFlightSince,
          visibilityState: document.visibilityState,
          online: navigator.onLine,
          lastRefreshAt: trigger === "live" ? null : lastRunAt,
          now,
          busy: false,
          liveHealthy: liveHealthyRef.current,
        })
      ) {
        return;
      }
      inFlightSince = now;
      if (trigger !== "live") {
        lastRunAt = now;
      }
      void Promise.resolve()
        .then(() => runRef.current())
        .catch(() => undefined)
        .finally(() => {
          inFlightSince = null;
          if (trigger === "live") {
            lastRunAt = Date.now();
          }
          if (rerun) {
            rerun = false;
            attempt("live");
          }
        });
    };
    attemptRef.current = attempt;

    const timer = window.setInterval(() => attempt("interval"), intervalMs);
    const onFocus = () => attempt("focus");
    const onVisibility = () => {
      if (document.visibilityState === "visible") attempt("visible");
    };
    const unsubscribeIdle = subscribeUserIdleResume(() => attempt("focus"));

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      attemptRef.current = () => undefined;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribeIdle();
      if (liveTimer.current !== null) {
        clearTimeout(liveTimer.current);
        liveTimer.current = null;
      }
    };
  }, [intervalMs]);
}
