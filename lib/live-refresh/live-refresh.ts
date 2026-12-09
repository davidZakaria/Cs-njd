import { LIVE_MIN_GAP_MS, skipIntervalForLive } from "@/lib/live/live-client";

/**
 * Shared rules for the quiet "live refresh" of staff pages.
 *
 * The client pieces (hooks/use-live-refresh.ts, hooks/use-visible-poll.ts,
 * components/layout/live-refresh.tsx) stay thin; every decision lives here so it can be
 * unit-tested without a browser.
 */

import { hasRowServerDrift } from "@/lib/live-refresh/row-server-drift";
import { isUserIdlePaused } from "@/lib/live-refresh/user-idle";

/** How often an open, visible tab re-reads its page. */
export const LIVE_REFRESH_INTERVAL_MS = 15_000;

/** Ignore focus/visibility bursts that arrive right after a refresh. */
export const LIVE_REFRESH_MIN_GAP_MS = 2_000;

/** A refresh that has not settled after this long no longer blocks the next one. */
export const LIVE_REFRESH_MAX_IN_FLIGHT_MS = 20_000;

/** Typed-but-unsaved input protects the page from refreshing for at most this long. */
export const LIVE_REFRESH_DIRTY_TTL_MS = 3 * 60_000;

/**
 * - interval: the timed poll (slowed to a 60s safety net while the live stream is healthy)
 * - focus / visible: the user came back to the tab
 * - live: the server said something relevant changed (lib/live)
 */
export type LiveRefreshTrigger = "interval" | "focus" | "visible" | "live";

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
  /** When true, background polls are paused until the user interacts again. */
  idlePaused?: boolean;
  /** True while the real-time stream is connected and listening. */
  liveHealthy?: boolean;
}): boolean {
  if (input.idlePaused ?? isUserIdlePaused(input.now)) return false;
  if (input.visibilityState !== "visible") return false;
  if (!input.online) return false;
  if (
    input.trigger === "interval" &&
    skipIntervalForLive({
      liveHealthy: input.liveHealthy === true,
      lastRunAt: input.lastRefreshAt,
      now: input.now,
    })
  ) {
    return false;
  }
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
  if (
    input.trigger === "live" &&
    input.lastRefreshAt !== null &&
    input.now - input.lastRefreshAt < LIVE_MIN_GAP_MS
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
  value?: string;
  isContentEditable?: boolean;
  isConnected?: boolean;
  hidden?: boolean;
  id?: string;
  offsetWidth?: number;
  offsetHeight?: number;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  getBoundingClientRect?: () => { width: number; height: number };
  closest?: (selector: string) => unknown;
  form?: unknown;
};

export type BusyOverlayLike = BusyElementLike;

export type BusyDocumentLike = {
  activeElement: BusyElementLike | null;
  querySelector: (selector: string) => unknown;
  querySelectorAll?: (selector: string) => Iterable<BusyOverlayLike>;
};

/** Mutable latch so a phantom overlay cannot block refresh past the busy TTL. */
export type BusyLatchState = {
  overlaySince: number | null;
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

/** Candidates for open overlay detection (filtered further below). */
export const OPEN_OVERLAY_CANDIDATE_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[aria-modal="true"]',
  `[${LIVE_REFRESH_PAUSE_ATTRIBUTE}]`,
].join(",");

function isIgnored(element: BusyElementLike): boolean {
  if (typeof element.closest === "function") {
    return Boolean(element.closest(`[${LIVE_REFRESH_IGNORE_ATTRIBUTE}]`));
  }
  return false;
}

function readFieldValue(element: BusyElementLike): string {
  if (typeof element.value === "string") return element.value;
  return element.getAttribute?.("value") ?? "";
}

function isHiddenOrZeroSize(element: BusyOverlayLike): boolean {
  if (element.hidden) return true;
  if (element.hasAttribute?.("hidden")) return true;
  if (element.getAttribute?.("aria-hidden") === "true") return true;
  const width = element.offsetWidth ?? element.getBoundingClientRect?.().width ?? 0;
  const height = element.offsetHeight ?? element.getBoundingClientRect?.().height ?? 0;
  return width === 0 && height === 0;
}

function hasExplicitOpenState(element: BusyOverlayLike): boolean {
  if (element.hasAttribute?.(LIVE_REFRESH_PAUSE_ATTRIBUTE)) return true;
  const state = element.getAttribute?.("data-state");
  if (state === "open") return true;
  if (state === "closed") return false;
  if (element.hasAttribute?.("data-open")) return true;
  if (element.getAttribute?.("data-closed") !== null) return false;
  const role = element.getAttribute?.("role");
  if (role === "dialog" || role === "alertdialog") {
    return element.getAttribute?.("aria-modal") === "true" && state !== "closed";
  }
  return false;
}

function hasExpandedTrigger(doc: BusyDocumentLike, element: BusyOverlayLike): boolean {
  const popupId = element.id;
  if (popupId && doc.querySelector) {
    const controls = doc.querySelector(`[aria-expanded="true"][aria-controls="${popupId}"]`);
    if (controls && !isHiddenOrZeroSize(controls as BusyOverlayLike)) return true;
  }
  const nodes = doc.querySelectorAll?.('[aria-expanded="true"]') ?? [];
  for (const trigger of nodes) {
    if (!isHiddenOrZeroSize(trigger)) return true;
  }
  return false;
}

/** True when a floating layer is actually open on screen (not a stale detached popup). */
export function isOpenOverlayElement(
  doc: BusyDocumentLike,
  element: BusyOverlayLike
): boolean {
  if (isHiddenOrZeroSize(element)) return false;
  if (element.hasAttribute?.(LIVE_REFRESH_PAUSE_ATTRIBUTE)) return true;
  if (hasExplicitOpenState(element)) return true;
  const role = element.getAttribute?.("role");
  if (role === "listbox" || role === "menu") {
    return hasExpandedTrigger(doc, element);
  }
  if (role === "dialog" || role === "alertdialog") {
    return false;
  }
  return false;
}

export function findOpenOverlay(
  doc: BusyDocumentLike
): BusyOverlayLike | null {
  if (doc.querySelectorAll) {
    for (const node of doc.querySelectorAll(OPEN_OVERLAY_CANDIDATE_SELECTOR)) {
      if (isOpenOverlayElement(doc, node)) return node;
    }
    return null;
  }
  const legacy = doc.querySelector(OPEN_OVERLAY_CANDIDATE_SELECTOR);
  return legacy ? (legacy as BusyOverlayLike) : null;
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
 * otherwise the mark expires after LIVE_REFRESH_DIRTY_TTL_MS, reverts to the initial
 * value, or when the field leaves the page). Filter and search boxes opt out with
 * `data-live-refresh-ignore`.
 */
export type DirtyTracker = {
  rememberInitial: (element: BusyElementLike) => void;
  markChanged: (element: BusyElementLike, now: number) => void;
  markSubmitted: (form: unknown) => void;
  isDirty: (now: number) => boolean;
  /** True while typed input still differs from its baseline (ignores the dirty TTL). */
  isSubstantivelyDirty: (now: number) => boolean;
  clear: () => void;
};

export function createDirtyTracker(
  ttlMs: number = LIVE_REFRESH_DIRTY_TTL_MS
): DirtyTracker {
  const changed = new Map<BusyElementLike, number>();
  const initialValues = new Map<BusyElementLike, string>();
  const baselined = new Set<BusyElementLike>();

  return {
    rememberInitial(element) {
      if (isIgnored(element)) return;
      const type = (element.type ?? "").toLowerCase();
      if (type === "search" || type === "hidden") return;
      if (baselined.has(element)) return;
      initialValues.set(element, readFieldValue(element));
      baselined.add(element);
    },
    markChanged(element, now) {
      if (isIgnored(element)) return;
      const type = (element.type ?? "").toLowerCase();
      if (type === "search" || type === "hidden") return;
      changed.set(element, now);
    },
    markSubmitted(form) {
      for (const element of [...changed.keys()]) {
        if (element.form === form) {
          changed.delete(element);
          initialValues.delete(element);
          baselined.delete(element);
        }
      }
    },
    isSubstantivelyDirty(now) {
      for (const [element] of [...changed.entries()]) {
        if (element.isConnected === false) {
          changed.delete(element);
          initialValues.delete(element);
          baselined.delete(element);
          continue;
        }
        if (baselined.has(element)) {
          const initial = initialValues.get(element);
          if (initial !== undefined && readFieldValue(element) === initial) {
            changed.delete(element);
            initialValues.delete(element);
            baselined.delete(element);
            continue;
          }
        }
      }
      return changed.size > 0;
    },
    isDirty(now) {
      for (const [element, at] of [...changed.entries()]) {
        if (element.isConnected === false) {
          changed.delete(element);
          initialValues.delete(element);
          baselined.delete(element);
          continue;
        }
        if (baselined.has(element)) {
          const initial = initialValues.get(element);
          if (initial !== undefined && readFieldValue(element) === initial) {
            changed.delete(element);
            initialValues.delete(element);
            baselined.delete(element);
            continue;
          }
        }
        if (now - at > ttlMs) {
          changed.delete(element);
          initialValues.delete(element);
          baselined.delete(element);
        }
      }
      return changed.size > 0;
    },
    clear() {
      changed.clear();
      initialValues.clear();
      baselined.clear();
    },
  };
}

function isOverlayBlocking(
  doc: BusyDocumentLike,
  dirty: DirtyTracker,
  now: number,
  latch: BusyLatchState | undefined
): boolean {
  const open = findOpenOverlay(doc);
  if (!open) {
    if (latch) latch.overlaySince = null;
    return false;
  }
  if (dirty.isSubstantivelyDirty(now)) {
    return true;
  }
  if (!latch) return true;
  if (latch.overlaySince === null) latch.overlaySince = now;
  if (now - latch.overlaySince > LIVE_REFRESH_DIRTY_TTL_MS) {
    return false;
  }
  return true;
}

export function isUserBusy(
  doc: BusyDocumentLike,
  dirty: DirtyTracker,
  now: number,
  latch?: BusyLatchState
): boolean {
  if (isTypingTarget(doc.activeElement)) return true;
  if (hasRowServerDrift()) return true;
  if (isOverlayBlocking(doc, dirty, now, latch)) return true;
  return dirty.isDirty(now);
}
