"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  initialTvPollState,
  markTvPollFailure,
  markTvPollSuccess,
  TV_REFRESH_INTERVAL_MS,
  type TvPollState,
} from "@/lib/tv/tv-poll";
import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";

function redirectToTvLogin() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const locale = segments[0] === "ar" || segments[0] === "en" ? segments[0] : "ar";
  const callback = encodeURIComponent(`/${locale}/tv`);
  window.location.assign(`/${locale}/login?callbackUrl=${callback}`);
}

export function useTvStatsPoll(initialData: TvDisplayStatsPayload | null) {
  const [state, setState] = useState<TvPollState>(() =>
    initialTvPollState(initialData)
  );
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const response = await fetch("/api/tv/stats", {
        cache: "no-store",
        credentials: "include",
      });
      if (response.status === 401) {
        redirectToTvLogin();
        return;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as TvDisplayStatsPayload;
      setState((prev) => markTvPollSuccess(prev, data));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to refresh stats";
      setState((prev) => markTvPollFailure(prev, message));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh();
    }, TV_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return { state, refresh };
}