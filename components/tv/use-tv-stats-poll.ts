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