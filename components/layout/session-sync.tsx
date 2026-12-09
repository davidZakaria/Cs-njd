"use client";

import { useCallback, useEffect, useRef } from "react";

import { useRouter } from "@/i18n/navigation";
import {
  SESSION_SYNC_EVENT,
  shouldRefreshSessionCookie,
  type SessionSyncKind,
} from "@/lib/auth/session-sync-client";
import { canRunAutomaticRouterRefresh } from "@/lib/app-version/automatic-router-refresh";

/**
 * Applies role and account changes to an open tab without signing out (renders nothing).
 *
 * - `cookieStale` (from the server render): the session cookie still has an older role than
 *   the database. Re-issue it once, then re-render so menus and route access match.
 * - The live stream says "refresh" (role changed) or "revoked" (deactivated / signed out
 *   elsewhere) within about a minute of the change.
 */
export function SessionSync({ cookieStale }: { cookieStale: boolean }) {
  const router = useRouter();
  const lastRefreshAt = useRef<number | null>(null);
  const inFlight = useRef(false);

  const refreshCookie = useCallback(async () => {
    const now = Date.now();
    if (inFlight.current || !shouldRefreshSessionCookie(lastRefreshAt.current, now)) return;
    inFlight.current = true;
    lastRefreshAt.current = now;
    try {
      const response = await fetch("/api/auth/session", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const body = (await response.json().catch(() => null)) as { user?: unknown } | null;
      if (!response.ok || !body || !body.user) {
        // Signed out or revoked on the server: let the server route the user.
        window.location.reload();
        return;
      }
      if (!(await canRunAutomaticRouterRefresh(now))) return;
      router.refresh();
    } catch {
      // offline: the next trigger tries again
    } finally {
      inFlight.current = false;
    }
  }, [router]);

  useEffect(() => {
    if (cookieStale) void refreshCookie();
  }, [cookieStale, refreshCookie]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const kind = (event as CustomEvent<SessionSyncKind>).detail;
      if (kind === "revoked") {
        window.location.reload();
        return;
      }
      if (kind === "refresh") void refreshCookie();
    };
    window.addEventListener(SESSION_SYNC_EVENT, onSync);
    return () => window.removeEventListener(SESSION_SYNC_EVENT, onSync);
  }, [refreshCookie]);

  return null;
}
