/**
 * Shared “user is away” signal for live refresh and inbox/badge polls.
 * Background timers stop after LIVE_REFRESH_IDLE_CUTOFF_MS without pointer, key,
 * scroll, or focus activity; the next input resumes them immediately.
 */

export const LIVE_REFRESH_IDLE_CUTOFF_MS = 20 * 60_000;

let lastUserActivityAt = typeof Date !== "undefined" ? Date.now() : 0;
let listenersInstalled = false;
const resumeListeners = new Set<() => void>();

export function touchUserActivity(now: number = Date.now()): void {
  const wasIdle = isUserIdlePaused(now - 1);
  lastUserActivityAt = now;
  if (wasIdle) {
    for (const listener of resumeListeners) listener();
  }
}

export function isUserIdlePaused(now: number = Date.now()): boolean {
  return now - lastUserActivityAt >= LIVE_REFRESH_IDLE_CUTOFF_MS;
}

/** Test helper: reset module state. */
export function resetUserIdleForTests(now: number = Date.now()): void {
  lastUserActivityAt = now;
  resumeListeners.clear();
}

export function subscribeUserIdleResume(listener: () => void): () => void {
  resumeListeners.add(listener);
  return () => resumeListeners.delete(listener);
}

export function ensureUserIdleListeners(): void {
  if (typeof window === "undefined" || listenersInstalled) return;
  listenersInstalled = true;
  const onActivity = () => touchUserActivity();
  window.addEventListener("pointerdown", onActivity, { passive: true });
  window.addEventListener("keydown", onActivity);
  window.addEventListener("scroll", onActivity, { passive: true, capture: true });
  window.addEventListener("focus", onActivity);
}
