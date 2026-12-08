import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";

export type TvPollState = {
  data: TvDisplayStatsPayload | null;
  fetchedAt: number | null;
  isStale: boolean;
  error: string | null;
};

export const TV_REFRESH_INTERVAL_MS = 60_000;

export function initialTvPollState(
  seed: TvDisplayStatsPayload | null
): TvPollState {
  return {
    data: seed,
    fetchedAt: seed ? Date.now() : null,
    isStale: false,
    error: null,
  };
}

export function markTvPollSuccess(
  _prev: TvPollState,
  data: TvDisplayStatsPayload,
  now = Date.now()
): TvPollState {
  return {
    data,
    fetchedAt: now,
    isStale: false,
    error: null,
  };
}

export function markTvPollFailure(prev: TvPollState, message: string): TvPollState {
  if (!prev.data) {
    return { ...prev, isStale: true, error: message };
  }
  return {
    ...prev,
    isStale: true,
    error: message,
  };
}