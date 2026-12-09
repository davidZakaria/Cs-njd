/**
 * Browser side of the version check (see lib/app-version/app-version.ts).
 *
 * One small store per tab. Reporters:
 * - every same-origin fetch response (page refreshes, polls, server actions) via a
 *   pass-through `window.fetch` wrapper that only reads two response headers,
 * - the live stream `ready` event (lib/live/live-connection.ts),
 * - an explicit GET /api/version on focus / tab shown (throttled).
 *
 * Safe to import anywhere: without `window` it does nothing.
 */
import {
  APP_VERSION,
  inspectResponse,
  isDifferentVersion,
  isServerActionRequest,
  shouldCheckVersion,
  type UpdateReason,
} from "@/lib/app-version/app-version";
import { msSinceUserActivity } from "@/lib/live-refresh/user-idle";

/**
 * An action that fails within this long of a click or key press is treated as the user's
 * own (show the "not saved" notice, never auto-reload). Older ones were background polls:
 * they only mean "this tab is out of date", so the tab may reload itself when safe.
 */
export const ACTION_USER_WINDOW_MS = 5_000;

export const APP_VERSION_URL = "/api/version";

export type UpdateState = {
  /** Newer build the server reported, when known. */
  serverVersion: string | null;
  /** Why the bar is showing; null while this tab is up to date. */
  reason: UpdateReason | null;
  detectedAt: number | null;
};

let state: UpdateState = { serverVersion: null, reason: null, detectedAt: null };
const listeners = new Set<(next: UpdateState) => void>();
let fetchWrapped = false;
let lastCheckAt: number | null = null;
let versionCheckInFlight: Promise<CheckServerVersionResult> | null = null;

export type CheckServerVersionResult = { success: true } | { success: false };

function emit(next: UpdateState) {
  state = next;
  for (const listener of [...listeners]) {
    try {
      listener(state);
    } catch {
      // a broken listener must not stop the others
    }
  }
}

export function getUpdateState(): UpdateState {
  return state;
}

/** True once this tab knows the server is on a newer build (or an action mismatch). */
export function isUpdateAvailable(): boolean {
  return state.reason !== null;
}

/** When /api/version was last fetched; used before automatic router.refresh(). */
export function getLastVersionCheckAt(): number | null {
  return lastCheckAt;
}

export function subscribeUpdateState(listener: (next: UpdateState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A server said which build it runs. */
export function reportServerVersion(version: string | null | undefined, now = Date.now()) {
  if (!isDifferentVersion(version, APP_VERSION)) return;
  if (state.serverVersion === version && state.reason) return;
  emit({
    serverVersion: version ?? null,
    // An action failure is the stronger message; keep it if already showing.
    reason: state.reason === "action" ? "action" : "version",
    detectedAt: state.detectedAt ?? now,
  });
}

/** A server action this tab called does not exist on the server any more. */
export function reportActionNotFound(
  options: { userInitiated?: boolean; now?: number } = {}
) {
  const now = options.now ?? Date.now();
  const userInitiated = options.userInitiated ?? true;
  if (!userInitiated) {
    // Background poll: same meaning as a newer version, unless the user already failed.
    if (state.reason) return;
    emit({ serverVersion: state.serverVersion, reason: "version", detectedAt: now });
    return;
  }
  emit({ serverVersion: state.serverVersion, reason: "action", detectedAt: now });
}

/** Test helper. */
export function resetUpdateStateForTests() {
  state = { serverVersion: null, reason: null, detectedAt: null };
  listeners.clear();
  lastCheckAt = null;
  versionCheckInFlight = null;
}

function isSameOrigin(input: RequestInfo | URL): boolean {
  try {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;
    return new URL(raw, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Wrap `window.fetch` once. The wrapper never changes the request or the response; it only
 * reads the version / action-not-found headers of same-origin responses.
 */
export function installFetchVersionWatch() {
  if (typeof window === "undefined" || fetchWrapped || typeof window.fetch !== "function") {
    return;
  }
  fetchWrapped = true;
  const original = window.fetch.bind(window);
  const wrapped: typeof window.fetch = async (input, init) => {
    const response = await original(input, init);
    try {
      if (isSameOrigin(input)) {
        const seen = inspectResponse({
          isServerAction: isServerActionRequest(input, init ?? null),
          headers: response.headers,
          status: response.status,
        });
        if (seen.actionNotFound) {
          reportActionNotFound({
            userInitiated: msSinceUserActivity() < ACTION_USER_WINDOW_MS,
          });
        }
        if (seen.version) reportServerVersion(seen.version);
      }
    } catch {
      // never let the watcher break a request
    }
    return response;
  };
  window.fetch = wrapped;
}

/** Ask the server for its version (throttled unless `force`). */
export async function checkServerVersion(
  options?: { force?: boolean }
): Promise<CheckServerVersionResult> {
  if (typeof window === "undefined") return { success: false };
  if (versionCheckInFlight) return versionCheckInFlight;

  versionCheckInFlight = runServerVersionCheck(options).finally(() => {
    versionCheckInFlight = null;
  });
  return versionCheckInFlight;
}

async function runServerVersionCheck(
  options?: { force?: boolean }
): Promise<CheckServerVersionResult> {
  const now = Date.now();
  if (
    !shouldCheckVersion({
      lastCheckAt,
      now,
      visible:
        typeof document === "undefined" ||
        document.visibilityState === "visible",
      online:
        typeof navigator === "undefined" || navigator.onLine !== false,
      force: options?.force,
    })
  ) {
    return { success: false };
  }
  try {
    const response = await fetch(APP_VERSION_URL, {
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { success: false };
    const body = (await response.json().catch(() => null)) as { v?: unknown } | null;
    if (!body || typeof body.v !== "string") return { success: false };
    lastCheckAt = Date.now();
    reportServerVersion(body.v);
    return { success: true };
  } catch {
    // offline or mid-deploy: the next trigger tries again
    return { success: false };
  }
}
