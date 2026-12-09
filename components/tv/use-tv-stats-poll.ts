"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  clearTvAuth401Tracker,
  createTvAuth401Tracker,
  recordTvAuth401,
  type TvAuth401Tracker,
} from "@/lib/tv/tv-poll-auth";
import {
  initialTvPollState,
  markTvPollFailure,
  markTvPollSuccess,
  TV_REFRESH_INTERVAL_MS,
  type TvPollState,
} from "@/lib/tv/tv-poll";
import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";
import { useLiveEvents } from "@/hooks/use-live-events";
import { liveEventDelayMs, TV_LIVE_STREAM_URL } from "@/lib/live/live-client";

function redirectToTvLogin() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const locale = segments[0] === "ar" || segments[0] === "en" ? segments[0] : "ar";
  const callback = encodeURIComponent(`/${locale}/tv`);
  window.location.assign(`/${locale}/login?callbackUrl=${callback}`);
}

export function useTvStatsPoll(
  initialData: TvDisplayStatsPayload,
  options?: { startOffline?: boolean }
) {
  const [state, setState] = useState<TvPollState>(() => {
    const base = initialTvPollState(initialData);
    if (options?.startOffline) {
      return { ...base, isStale: true, error: "HTTP 503" };
    }
    return base;
  });
  const inFlight = useRef(false);
  const rerun = useRef(false);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const auth401 = useRef<TvAuth401Tracker>(createTvAuth401Tracker());

  const refresh = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      rerun.current = true;
      return;
    }
    inFlight.current = true;
    try {
      const response = await fetch("/api/tv/stats", {
        cache: "no-store",
        credentials: "include",
      });
      if (response.status === 401) {
        const result = recordTvAuth401(auth401.current);
        auth401.current = result.tracker;
        if (result.shouldRedirect) {
          redirectToTvLogin();
        } else {
          setState((prev) => markTvPollFailure(prev, "HTTP 401"));
        }
        return;
      }
      if (response.status === 503) {
        setState((prev) => markTvPollFailure(prev, "HTTP 503"));
        return;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      auth401.current = clearTvAuth401Tracker();
      const data = (await response.json()) as TvDisplayStatsPayload;
      setState((prev) => markTvPollSuccess(prev, data));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to refresh stats";
      setState((prev) => markTvPollFailure(prev, message));
    } finally {
      inFlight.current = false;
      if (rerun.current) {
        rerun.current = false;
        void refreshRef.current();
      }
    }
  }, []);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useLiveEvents(TV_LIVE_STREAM_URL, () => {
    if (liveTimer.current !== null) return;
    liveTimer.current = setTimeout(() => {
      liveTimer.current = null;
      void refresh();
    }, liveEventDelayMs());
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh();
    }, TV_REFRESH_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      if (liveTimer.current !== null) {
        clearTimeout(liveTimer.current);
        liveTimer.current = null;
      }
    };
  }, [refresh]);

  return { state, refresh };
}
