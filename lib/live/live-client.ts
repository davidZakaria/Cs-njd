/**
 * Browser-side rules for real-time updates, kept free of DOM/React so they can be
 * unit-tested. The connection itself lives in lib/live/live-connection.ts.
 */
import type { LiveClientMessage, LiveTopic } from "@/lib/live/live-events";

export const STAFF_LIVE_STREAM_URL = "/api/live/stream";
export const TV_LIVE_STREAM_URL = "/api/tv/live";

/** While the live stream is healthy, timed polling only runs this often (safety net). */
export const LIVE_SAFETY_NET_INTERVAL_MS = 60_000;

/** Merge events that arrive close together into one re-read. */
export const LIVE_EVENT_DEBOUNCE_MS = 300;

/**
 * Random extra wait so ~30 open screens do not all re-read in the same instant (nginx
 * allows 20 req/s per client address with a burst of 40).
 */
export const LIVE_EVENT_JITTER_MS = 700;

/** While the user is busy, a queued live re-read is retried this often. */
export const LIVE_BUSY_RETRY_MS = 1_500;

/**
 * Two live re-reads of the same page are at least this far apart, so a burst of changes
 * (an import, a busy minute) costs each open tab at most one re-read every 3s. An isolated
 * change is still shown within about a second.
 */
export const LIVE_MIN_GAP_MS = 3_000;

/** A tab hidden this long closes its stream; it reconnects (and re-reads) when shown. */
export const LIVE_HIDDEN_DISCONNECT_MS = 5 * 60_000;

const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

export function liveReconnectDelayMs(attempt: number, random: number = Math.random()): number {
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.5 + 0.5 * random));
}

export function liveEventDelayMs(random: number = Math.random()): number {
  return LIVE_EVENT_DEBOUNCE_MS + Math.round(random * LIVE_EVENT_JITTER_MS);
}

export function parseLiveClientMessage(raw: string): LiveClientMessage | null {
  try {
    const value = JSON.parse(raw) as Partial<LiveClientMessage> | null;
    if (!value || !Array.isArray(value.e)) return null;
    const events = value.e.filter(
      (event): event is LiveClientMessage["e"][number] =>
        !!event && typeof event === "object" && typeof event.t === "string"
    );
    return value.all === true ? { e: events, all: true } : { e: events };
  } catch {
    return null;
  }
}

/** True when the message touches any of `topics` (or asks everyone to re-read). */
export function liveMessageHasTopic(
  message: LiveClientMessage,
  topics: readonly LiveTopic[]
): boolean {
  if (message.all) return true;
  return message.e.some((event) => topics.includes(event.t));
}

const UNIT_DETAIL_PATTERNS = [
  /^\/units\/([^/]+)$/,
  /^\/operations\/units\/([^/]+)$/,
  /^\/engineering\/units\/([^/]+)$/,
];

function stripLocale(pathname: string): string {
  const match = /^\/(en|ar)(?=\/|$)/.exec(pathname);
  const rest = match ? pathname.slice(match[0].length) : pathname;
  const normalized = rest === "" ? "/" : rest;
  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
}

/**
 * Should a live-refreshed page re-read for this message?
 * - Notifications alone never re-read a page (the inbox, sidebar and bell handle them).
 * - A unit detail page ignores changes that name a different unit.
 */
export function liveMessageAffectsPath(
  pathname: string | null | undefined,
  message: LiveClientMessage
): boolean {
  if (!pathname) return false;
  if (message.all) return true;
  const path = stripLocale(pathname);
  const events = message.e.filter((event) => event.t !== "notification");
  if (events.length === 0) return false;
  for (const pattern of UNIT_DETAIL_PATTERNS) {
    const match = pattern.exec(path);
    if (match) {
      const unitId = decodeURIComponent(match[1]);
      return events.some((event) => !event.u || event.u === unitId);
    }
  }
  return true;
}

/** Timed polls skip a tick while live is healthy and the last read is recent enough. */
export function skipIntervalForLive(input: {
  liveHealthy: boolean;
  lastRunAt: number | null;
  now: number;
}): boolean {
  if (!input.liveHealthy || input.lastRunAt === null) return false;
  return input.now - input.lastRunAt < LIVE_SAFETY_NET_INTERVAL_MS;
}
