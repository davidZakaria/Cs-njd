"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";

import { useRouter } from "@/i18n/navigation";
import { useLiveEvents } from "@/hooks/use-live-events";
import {
  LIVE_BUSY_RETRY_MS,
  liveEventDelayMs,
  liveMessageAffectsPath,
  STAFF_LIVE_STREAM_URL,
} from "@/lib/live/live-client";
import {
  createDirtyTracker,
  isUserBusy,
  LIVE_REFRESH_INTERVAL_MS,
  shouldRunLiveRefresh,
  type BusyElementLike,
  type BusyLatchState,
  type LiveRefreshTrigger,
} from "@/lib/live-refresh/live-refresh";
import {
  ensureUserIdleListeners,
  subscribeUserIdleResume,
} from "@/lib/live-refresh/user-idle";
import { canRunAutomaticRouterRefresh } from "@/lib/app-version/automatic-router-refresh";

/**
 * Quietly re-reads the current server-rendered page so changes made by other staff show
 * up without a manual reload.
 *
 * - `router.refresh()` is a soft refresh: client state, scroll position and filters stay.
 * - Runs every 15s while the tab is visible, and right away when the window regains focus
 *   or the tab becomes visible again.
 * - Never overlaps: the next refresh waits until the previous one has settled.
 * - Skips a refresh while the user is typing, has a dialog/menu open, or has changed a
 *   field and not saved it yet (see lib/live-refresh/live-refresh.ts).
 * - Real time: when the live stream reports a change relevant to `path`, refreshes within
 *   about a second. If the user is busy, the refresh waits and runs once they are free.
 *   While the stream is healthy the 15s timer only acts as a 60s safety net.
 */
export function useLiveRefresh(
  enabled: boolean,
  options?: { intervalMs?: number; path?: string | null }
) {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const [isPending, startTransition] = useTransition();
  const inFlightSince = useRef<number | null>(null);
  const sawPending = useRef(false);
  const lastRefreshAt = useRef<number | null>(null);
  const dirty = useRef(createDirtyTracker());
  const busyLatch = useRef<BusyLatchState>({ overlaySince: null });
  const intervalMs = options?.intervalMs ?? LIVE_REFRESH_INTERVAL_MS;
  const pathRef = useRef(options?.path ?? null);
  useEffect(() => {
    pathRef.current = options?.path ?? null;
  }, [options?.path]);
  const liveHealthyRef = useRef(false);
  const pendingLive = useRef(false);
  const liveTimer = useRef<number | null>(null);

  // The transition stays pending until the refreshed page has been applied.
  useEffect(() => {
    if (isPending) {
      sawPending.current = true;
    } else if (sawPending.current) {
      sawPending.current = false;
      inFlightSince.current = null;
    }
  }, [isPending]);

  const attempt = useCallback(
    async (trigger: LiveRefreshTrigger) => {
      const now = Date.now();
      const busy = isUserBusy(document, dirty.current, now, busyLatch.current);
      const run = shouldRunLiveRefresh({
        trigger,
        inFlightSince: inFlightSince.current,
        visibilityState: document.visibilityState,
        online: navigator.onLine,
        lastRefreshAt: lastRefreshAt.current,
        now,
        busy,
        liveHealthy: liveHealthyRef.current,
      });
      if (!run) return false;
      if (!(await canRunAutomaticRouterRefresh(now))) return false;
      pendingLive.current = false;
      inFlightSince.current = now;
      lastRefreshAt.current = now;
      sawPending.current = false;
      startTransition(() => {
        routerRef.current.refresh();
      });
      return true;
    },
    [startTransition]
  );

  const tryLiveRef = useRef<() => void>(() => undefined);
  const tryLive = useCallback(async () => {
    liveTimer.current = null;
    if (!pendingLive.current) return;
    if (document.visibilityState !== "visible") return;
    if (await attempt("live")) return;
    liveTimer.current = window.setTimeout(() => tryLiveRef.current(), LIVE_BUSY_RETRY_MS);
  }, [attempt]);
  useEffect(() => {
    tryLiveRef.current = tryLive;
  }, [tryLive]);

  const queueLive = useCallback(
    (delayMs: number) => {
      pendingLive.current = true;
      if (liveTimer.current === null) {
        liveTimer.current = window.setTimeout(() => void tryLive(), delayMs);
      }
    },
    [tryLive]
  );

  const liveHealthy = useLiveEvents(enabled ? STAFF_LIVE_STREAM_URL : null, (message) => {
    if (liveMessageAffectsPath(pathRef.current, message)) queueLive(liveEventDelayMs());
  });
  useEffect(() => {
    liveHealthyRef.current = liveHealthy;
  }, [liveHealthy]);

  useEffect(() => {
    if (!enabled) return;

    ensureUserIdleListeners();
    const tracker = dirty.current;
    tracker.clear();
    busyLatch.current.overlaySince = null;
    lastRefreshAt.current = Date.now();

    const timer = window.setInterval(() => void attempt("interval"), intervalMs);
    const onFocus = () => void attempt("focus");
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      void attempt("visible");
      if (pendingLive.current) void queueLive(0);
    };
    const onFieldFocused = (event: Event) => {
      if (!event.isTrusted) return;
      const target = event.target as BusyElementLike | null;
      if (target) tracker.rememberInitial(target);
    };
    const onFieldChanged = (event: Event) => {
      if (!event.isTrusted) return;
      const target = event.target as BusyElementLike | null;
      if (target) tracker.markChanged(target, Date.now());
    };
    const onFormDone = (event: Event) => {
      tracker.markSubmitted(event.target);
    };
    const unsubscribeIdle = subscribeUserIdleResume(() => void attempt("focus"));

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("focusin", onFieldFocused, true);
    document.addEventListener("input", onFieldChanged, true);
    document.addEventListener("change", onFieldChanged, true);
    document.addEventListener("submit", onFormDone, true);
    document.addEventListener("reset", onFormDone, true);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("focusin", onFieldFocused, true);
      document.removeEventListener("input", onFieldChanged, true);
      document.removeEventListener("change", onFieldChanged, true);
      document.removeEventListener("submit", onFormDone, true);
      document.removeEventListener("reset", onFormDone, true);
      unsubscribeIdle();
      tracker.clear();
      if (liveTimer.current !== null) {
        window.clearTimeout(liveTimer.current);
        liveTimer.current = null;
      }
      pendingLive.current = false;
    };
  }, [attempt, enabled, intervalMs, queueLive]);
}
