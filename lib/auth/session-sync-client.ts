/**
 * Browser side of "role / account changes apply without signing out".
 *
 * - `refresh`: GET /api/auth/session re-runs the server session callback (which re-reads
 *   the user) and writes a fresh session cookie, so the middleware sees the new role.
 * - `revoked`: reload; the server then sends the user to the login page.
 */
export const SESSION_SYNC_EVENT = "njd:session-sync";

export type SessionSyncKind = "refresh" | "revoked";

/** At most one cookie refresh per tab in this window (guards against loops). */
export const SESSION_REFRESH_MIN_GAP_MS = 30_000;

export function shouldRefreshSessionCookie(lastAt: number | null, now: number): boolean {
  return lastAt === null || now - lastAt >= SESSION_REFRESH_MIN_GAP_MS;
}

/** Called by the live stream (lib/live/live-connection.ts) for its `session` event. */
export function dispatchSessionSync(kind: SessionSyncKind) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SessionSyncKind>(SESSION_SYNC_EVENT, { detail: kind }));
}

export function parseSessionSyncMessage(raw: string): SessionSyncKind | null {
  try {
    const data = JSON.parse(raw) as { revoked?: unknown; refresh?: unknown };
    if (data.revoked === true) return "revoked";
    if (data.refresh === true) return "refresh";
  } catch {
    // ignore malformed
  }
  return null;
}
