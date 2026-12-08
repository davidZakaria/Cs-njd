export const TV_AUTH401_REDIRECT_THRESHOLD = 2;
export const TV_AUTH401_REDIRECT_MIN_GAP_MS = 30_000;

export type TvAuth401Tracker = {
  count: number;
  firstAt: number | null;
  lastAt: number | null;
};

export function createTvAuth401Tracker(): TvAuth401Tracker {
  return { count: 0, firstAt: null, lastAt: null };
}

export function recordTvAuth401(
  tracker: TvAuth401Tracker,
  now = Date.now()
): { tracker: TvAuth401Tracker; shouldRedirect: boolean } {
  const count = tracker.count + 1;
  const firstAt = tracker.firstAt ?? now;
  const updated: TvAuth401Tracker = { count, firstAt, lastAt: now };

  const spanMs = now - firstAt;
  const shouldRedirect =
    count >= TV_AUTH401_REDIRECT_THRESHOLD &&
    spanMs >= TV_AUTH401_REDIRECT_MIN_GAP_MS;

  return { tracker: updated, shouldRedirect };
}

export function clearTvAuth401Tracker(): TvAuth401Tracker {
  return createTvAuth401Tracker();
}