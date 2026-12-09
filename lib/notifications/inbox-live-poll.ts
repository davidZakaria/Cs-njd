import type { InboxSnapshot } from "@/lib/notifications/inbox-read";

/** How often the Notifications page and sidebar badge re-read while visible. */
export const INBOX_LIVE_POLL_INTERVAL_MS = 15_000;

/** Ignore focus/visibility bursts that arrive right after a successful read. */
export const INBOX_LIVE_POLL_MIN_GAP_MS = 2_000;

export const INBOX_SNAPSHOT_URL = "/api/notifications/inbox";

export function buildInboxSnapshotUrl(locale: string): string {
  const safeLocale = locale === "ar" ? "ar" : "en";
  return `${INBOX_SNAPSHOT_URL}?locale=${safeLocale}`;
}

export type InboxPollTrigger =
  | "mount"
  | "interval"
  | "focus"
  | "visible"
  | "manual";

/**
 * Decide whether a poll should hit the network.
 * - Never overlap an in-flight request.
 * - Interval ticks are skipped while the tab is hidden (nothing to show).
 * - Focus/visible triggers always refresh (unless in flight), so returning to
 *   the tab shows new call logs immediately instead of waiting for the timer.
 */
export function shouldRunInboxPoll(input: {
  trigger: InboxPollTrigger;
  inFlight: boolean;
  visibilityState: "visible" | "hidden" | string;
  lastSuccessAt: number | null;
  now: number;
}): boolean {
  if (input.inFlight) return false;
  if (input.trigger === "interval" && input.visibilityState !== "visible") {
    return false;
  }
  if (
    (input.trigger === "focus" || input.trigger === "visible") &&
    input.lastSuccessAt !== null &&
    input.now - input.lastSuccessAt < INBOX_LIVE_POLL_MIN_GAP_MS
  ) {
    return false;
  }
  return true;
}

function isSnapshot(value: unknown): value is InboxSnapshot {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<InboxSnapshot>;
  return (
    !!v.itemsByTab &&
    Array.isArray(v.itemsByTab.callLogs) &&
    Array.isArray(v.itemsByTab.requestsAndFiles) &&
    !!v.unreadCounts &&
    typeof v.unreadCounts.callLogs === "number" &&
    typeof v.unreadCounts.requestsAndFiles === "number" &&
    typeof v.unreadCounts.total === "number"
  );
}

export type InboxSnapshotFetchResult =
  | { ok: true; snapshot: InboxSnapshot }
  | { ok: false; status: number | null };

export async function fetchInboxSnapshot(
  locale: string,
  fetchImpl: typeof fetch = fetch
): Promise<InboxSnapshotFetchResult> {
  try {
    const response = await fetchImpl(buildInboxSnapshotUrl(locale), {
      cache: "no-store",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const body: unknown = await response.json();
    if (!isSnapshot(body)) {
      return { ok: false, status: response.status };
    }
    return { ok: true, snapshot: body };
  } catch {
    return { ok: false, status: null };
  }
}

/**
 * Out-of-order guard: drop a snapshot older than the one already applied.
 */
export function isNewerSnapshot(
  incoming: Pick<InboxSnapshot, "fetchedAt">,
  appliedFetchedAt: string | null
): boolean {
  if (!appliedFetchedAt) return true;
  const a = Date.parse(incoming.fetchedAt);
  const b = Date.parse(appliedFetchedAt);
  if (Number.isNaN(a) || Number.isNaN(b)) return true;
  return a >= b;
}