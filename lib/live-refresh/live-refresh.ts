/**
 * Shared rules for the quiet "live refresh" of staff pages.
 *
 * The client pieces (hooks/use-live-refresh.ts, hooks/use-visible-poll.ts,
 * components/layout/live-refresh.tsx) stay thin; every decision lives here so it can be
 * unit-tested without a browser.
 */

/** How often an open, visible tab re-reads its page. */
export const LIVE_REFRESH_INTERVAL_MS = 15_000;

/** Ignore focus/visibility bursts that arrive right after a refresh. */
export const LIVE_REFRESH_MIN_GAP_MS = 2_000;

/** A refresh that has not settled after this long no longer blocks the next one. */
export const LIVE_REFRESH_MAX_IN_FLIGHT_MS = 20_000;

/** Typed-but-unsaved input protects the page from refreshing for at most this long. */
export const LIVE_REFRESH_DIRTY_TTL_MS = 3 * 60_000;

export type LiveRefreshTrigger = "interval" | "focus" | "visible";

/**
 * Staff pages where other people's changes matter, matched on the path without the
 * locale prefix. Everything else (settings, admin, imports, backups, audit logs, user
 * management, document templates) is deliberately NOT refreshed.
 *
 * Excluded because they already poll on their own:
 * - /notifications (inbox live poll)
 * - /operations/requests (archive-file inbox feed)
 */
const LIVE_REFRESH_PATH_PATTERNS: RegExp[] = [
  /^\/dashboard$/,
  /^\/cases$/,
  /^\/units$/,
  /^\/units\/[^/]+$/,
  /^\/requests$/,
  /^\/requests\/[^/]+$/,
  /^\/operations$/,
  /^\/operations\/units\/[^/]+$/,
  /^\/operations\/requests\/[^/]+$/,
  /^\/executive$/,
  /^\/executive\/overdue-tasks$/,
  /^\/finance$/,
  /^\/finance\/overdue-tasks$/,
  /^\/legal$/,
  /^\/legal\/overdue-tasks$/,
  /^\/engineering$/,
  /^\/engineering\/units\/[^/]+$/,
];

function stripLocalePrefix(pathname: string): string {
  const match = /^\/(en|ar)(?=\/|$)/.exec(pathname);
  const rest = match ? pathname.slice(match[0].length) : pathname;
  const normalized = rest === "" ? "/" : rest;
  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
}

export function shouldLiveRefreshPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = stripLocalePrefix(pathname);
  return LIVE_REFRESH_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

export function shouldRunLiveRefresh(input: {
  trigger: LiveRefreshTrigger;
  /** Timestamp the current refresh started at, or null when none is running. */
  inFlightSince: number | null;
  visibilityState: string;
  online: boolean;
  lastRefreshAt: number | null;
  now: number;
  /** True while the user is typing, has a dialog/menu open or has unsaved input. */
  busy: boolean;
}): boolean {
  if (input.visibilityState !== "visible") return false;
  if (!input.online) return false;
  if (
    input.inFlightSince !== null &&
    input.now - input.inFlightSince < LIVE_REFRESH_MAX_IN_FLIGHT_MS
  ) {
    return false;
  }
  if (input.busy) return false;
  if (
    (input.trigger === "focus" || input.trigger === "visible") &&
    input.lastRefreshAt !== null &&
    input.now - input.lastRefreshAt < LIVE_REFRESH_MIN_GAP_MS
  ) {
    return false;
  }
  return true;
}

/* ---------------------------------------------------------------------------------- */
/* "Is the user in the middle of something?"                                          */
/* ---------------------------------------------------------------------------------- */

/** The few element members the busy check reads, so tests can pass plain objects. */
export type BusyElementLike = {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  isConnected?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
  form?: unknown;
};

export type BusyDocumentLike = {
  activeElement: BusyElementLike | null;
  querySelector: (selector: string) => unknown;
};

/** Marks something that must pause live refresh (add `data-live-refresh-pause`). */
export const LIVE_REFRESH_PAUSE_ATTRIBUTE = "data-live-refresh-pause";

/** Escape hatch: a field with this attribute is never treated as unsaved input. */
export const LIVE_REFRESH_IGNORE_ATTRIBUTE = "data-live-refresh-ignore";

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "submit",
  "reset",
  "image",
  "hidden",
  "checkbox",
  "radio",
  "range",
  "color",
]);

/** Open dialogs, sheets, popovers, menus and select lists (base-ui renders these with ARIA roles). */
const OPEN_OVERLAY_SELECTOR = [
  '[role="dialog"]:not([data-closed]):not([hidden])',
  '[role="alertdialog"]:not([data-closed]):not([hidden])',
  '[role="menu"]:not([data-closed]):not([hidden])',
  '[role="listbox"]:not([data-closed]):not([hidden])',
  '[aria-modal="true"]:not([data-closed]):not([hidden])',
  `[${LIVE_REFRESH_PAUSE_ATTRIBUTE}]`,
].join(",");

function isIgnored(element: BusyElementLike): boolean {
  if (typeof element.closest === "function") {
    return Boolean(element.closest(`[${LIVE_REFRESH_IGNORE_ATTRIBUTE}]`));
  }
  return false;
}

/** True for a field the user can type into right now (text-like input, textarea, select, editable). */
export function isTypingTarget(element: BusyElementLike | null | undefined): boolean {
  if (!element) return false;
  if (isIgnored(element)) return false;
  if (element.isContentEditable) return true;
  const tag = (element.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (element.type ?? "text").toLowerCase();
    if (type === "search") return false; // filter boxes keep their state across a refresh
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  const role = element.getAttribute?.("role");
  return role === "textbox";
}

/**
 * Tracks fields the user has changed but not yet saved (a form submit clears its fields;
 * otherwise the mark expires after LIVE_REFRESH_DIRTY_TTL_MS or when the field leaves the
 * page). Filter and search boxes opt out with `data-live-refresh-ignore`.
 */
export type DirtyTracker = {
  markChanged: (element: BusyElementLike, now: number) => void;
  markSubmitted: (form: unknown) => void;
  isDirty: (now: number) => boolean;
  clear: () => void;
};

export function createDirtyTracker(
  ttlMs: number = LIVE_REFRESH_DIRTY_TTL_MS
): DirtyTracker {
  const changed = new Map<BusyElementLike, number>();

  return {
    markChanged(element, now) {
      if (isIgnored(element)) return;
      const type = (element.type ?? "").toLowerCase();
      if (type === "search" || type === "hidden") return;
      changed.set(element, now);
    },
    markSubmitted(form) {
      for (const element of [...changed.keys()]) {
        if (element.form === form) changed.delete(element);
      }
    },
    isDirty(now) {
      for (const [element, at] of [...changed.entries()]) {
        if (now - at > ttlMs || element.isConnected === false) {
          changed.delete(element);
        }
      }
      return changed.size > 0;
    },
    clear() {
      changed.clear();
    },
  };
}

export function isUserBusy(
  doc: BusyDocumentLike,
  dirty: DirtyTracker,
  now: number
): boolean {
  if (isTypingTarget(doc.activeElement)) return true;
  if (doc.querySelector(OPEN_OVERLAY_SELECTOR)) return true;
  return dirty.isDirty(now);
}
