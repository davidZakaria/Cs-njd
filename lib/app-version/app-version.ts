/**
 * "Is this tab running the same build as the server?"
 *
 * The build version is baked into both the browser bundle and the server bundle at
 * `next build` time (next.config.ts `env.NEXT_PUBLIC_APP_VERSION`). Every response also
 * carries it in the APP_VERSION_HEADER header (next.config.ts `headers()`), and the live
 * stream repeats it in its `ready` event. When a tab sees a different value, it is an old
 * tab left open across a deploy: its server action ids may no longer exist, so it offers a
 * reload (and reloads on its own when that cannot lose anything).
 *
 * Pure rules only — the browser wiring lives in lib/app-version/version-client.ts.
 */

/** Response header that carries the server's build version. */
export const APP_VERSION_HEADER = "x-njd-app-version";

/** Version this bundle was built as ("dev" when unknown, e.g. `next dev`). */
export const APP_VERSION: string = process.env.NEXT_PUBLIC_APP_VERSION || "dev";

/** Explicit version checks (focus / tab shown) at most this often. */
export const VERSION_CHECK_MIN_GAP_MS = 60_000;

/** Background version check while the live stream is not connected. */
export const VERSION_POLL_INTERVAL_MS = 5 * 60_000;

/** A tab nobody has touched for this long may reload itself once an update is known. */
export const AUTO_RELOAD_IDLE_MS = 2 * 60_000;

/** How often the update bar re-checks whether an automatic reload is safe. */
export const AUTO_RELOAD_CHECK_MS = 5_000;

/** Do not reload twice within this window (guards against a reload loop). */
export const RELOAD_LOOP_GUARD_MS = 2 * 60_000;

/** Re-check /api/version before router.refresh() if the last check is older than this. */
export const AUTOMATIC_REFRESH_VERSION_RECHECK_MS = 5_000;

export type UpdateReason = "version" | "action";

/** True when `seen` is a real build version that differs from this bundle's. */
export function isDifferentVersion(
  seen: string | null | undefined,
  current: string = APP_VERSION
): boolean {
  if (!seen) return false;
  const value = seen.trim();
  if (!value || value === "dev" || current === "dev") return false;
  return value !== current;
}

/**
 * May the tab reload on its own right now?
 *
 * - Never while the user has unsaved input or an open dialog/menu (`busy`).
 * - Never right after an action failed: the user just tried something and should see why.
 * - Otherwise when the tab is hidden, or nobody has touched it for AUTO_RELOAD_IDLE_MS.
 * - Kiosk screens (TV) reload as soon as they are not busy.
 */
export function shouldAutoReload(input: {
  reason: UpdateReason;
  busy: boolean;
  hidden: boolean;
  idleMs: number;
  online: boolean;
  kiosk?: boolean;
  /** When this tab last reloaded itself for an update (sessionStorage), if ever. */
  lastAutoReloadAt?: number | null;
  now: number;
}): boolean {
  if (!input.online) return false;
  if (input.busy) return false;
  if (
    input.lastAutoReloadAt != null &&
    input.now - input.lastAutoReloadAt < RELOAD_LOOP_GUARD_MS
  ) {
    return false;
  }
  if (input.kiosk) return true;
  if (input.reason === "action") return false;
  return input.hidden || input.idleMs >= AUTO_RELOAD_IDLE_MS;
}

/** Should a focus / visibility / timer trigger fetch the version endpoint now? */
export function shouldCheckVersion(input: {
  lastCheckAt: number | null;
  now: number;
  visible: boolean;
  online: boolean;
  /** Bypass the gap (used by the slow background poll). */
  force?: boolean;
}): boolean {
  if (!input.visible || !input.online) return false;
  if (input.force) return true;
  return input.lastCheckAt === null || input.now - input.lastCheckAt >= VERSION_CHECK_MIN_GAP_MS;
}

/** Header Next.js sets when a server action id is unknown to this server. */
export const NEXT_ACTION_NOT_FOUND_HEADER = "x-nextjs-action-not-found";

type HeaderBag = { get(name: string): string | null };

/** What a finished fetch tells us about the server build. */
export function inspectResponse(input: {
  isServerAction: boolean;
  headers: HeaderBag;
  status: number;
}): { version: string | null; actionNotFound: boolean } {
  const version = input.headers.get(APP_VERSION_HEADER);
  const actionNotFound =
    input.isServerAction && input.headers.get(NEXT_ACTION_NOT_FOUND_HEADER) === "1";
  return { version: version && version.trim() ? version.trim() : null, actionNotFound };
}

/** True when the request init / Request carries Next's server-action header. */
export function isServerActionRequest(
  input: unknown,
  init?: { headers?: unknown } | null
): boolean {
  const read = (headers: unknown): boolean => {
    if (!headers) return false;
    if (typeof (headers as Headers).has === "function") {
      return (headers as Headers).has("next-action");
    }
    if (Array.isArray(headers)) {
      return headers.some(
        (pair) => Array.isArray(pair) && String(pair[0]).toLowerCase() === "next-action"
      );
    }
    if (typeof headers === "object") {
      return Object.keys(headers as Record<string, unknown>).some(
        (key) => key.toLowerCase() === "next-action"
      );
    }
    return false;
  };
  if (init && read(init.headers)) return true;
  if (input && typeof input === "object" && "headers" in (input as object)) {
    return read((input as { headers?: unknown }).headers);
  }
  return false;
}
