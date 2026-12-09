/**
 * Shared “user is away” signal for live refresh and inbox/badge polls.
 * Background timers stop after LIVE_REFRESH_IDLE_CUTOFF_MS without real input;
 * the next pointer/key/touch/wheel or tab visibility resumes them immediately.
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

/** Milliseconds since the last pointer / key / scroll / focus activity in this tab. */
export function msSinceUserActivity(now: number = Date.now()): number {
  return Math.max(0, now - lastUserActivityAt);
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
  const onUserInput = () => touchUserActivity();
  const onVisible = () => {
    if (document.visibilityState === "visible") touchUserActivity();
  };
  window.addEventListener("pointerdown", onUserInput, { passive: true });
  window.addEventListener("keydown", onUserInput);
  window.addEventListener("wheel", onUserInput, { passive: true });
  window.addEventListener("touchstart", onUserInput, { passive: true });
  document.addEventListener("visibilitychange", onVisible);
}
