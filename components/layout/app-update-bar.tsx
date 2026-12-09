"use client";

import { RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  AUTO_RELOAD_CHECK_MS,
  shouldAutoReload,
  VERSION_POLL_INTERVAL_MS,
} from "@/lib/app-version/app-version";
import {
  checkServerVersion,
  getUpdateState,
  installFetchVersionWatch,
  subscribeUpdateState,
  type UpdateState,
} from "@/lib/app-version/version-client";
import {
  consumeSavedPlace,
  readLastAutoReloadAt,
  reloadForUpdate,
} from "@/lib/app-version/reload-place";
import {
  createDirtyTracker,
  isUserBusy,
  type BusyElementLike,
  type BusyLatchState,
} from "@/lib/live-refresh/live-refresh";
import { ensureUserIdleListeners, msSinceUserActivity } from "@/lib/live-refresh/user-idle";
import { hasUnsavedRowEdits } from "@/lib/live-refresh/unsaved-row-edits";
import { isLiveHealthy } from "@/lib/live/live-connection";
import { STAFF_LIVE_STREAM_URL } from "@/lib/live/live-client";
import { cn } from "@/lib/utils";

/** Unsaved input blocks an automatic reload for this long (a reload loses it for good). */
const RELOAD_DIRTY_TTL_MS = 8 * 60 * 60_000;

/**
 * Notices when this tab is older than the server (a deploy happened while it was open) and
 * offers a reload. Reloads on its own only when nothing can be lost: no unsaved input, no
 * open dialog or menu, and the tab is hidden or has not been touched for a while.
 * `kiosk` (TV wall) renders nothing and reloads as soon as it is not busy.
 */
export function AppUpdateBar({ kiosk = false }: { kiosk?: boolean }) {
  const t = useTranslations("appUpdate");
  const [update, setUpdate] = useState<UpdateState>(() => getUpdateState());
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const dirty = useRef(createDirtyTracker(RELOAD_DIRTY_TTL_MS));
  const latch = useRef<BusyLatchState>({ overlaySince: null });

  useEffect(() => {
    installFetchVersionWatch();
    ensureUserIdleListeners();
    consumeSavedPlace();
    return subscribeUpdateState(setUpdate);
  }, []);

  // Version checks: on focus / tab shown (throttled), and a slow poll while the live
  // stream is down (when it is up, its `ready` event carries the version).
  useEffect(() => {
    const onFocus = () => void checkServerVersion();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void checkServerVersion();
    };
    const timer = window.setInterval(() => {
      if (!kiosk && isLiveHealthy(STAFF_LIVE_STREAM_URL)) return;
      void checkServerVersion({ force: true });
    }, VERSION_POLL_INTERVAL_MS);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [kiosk]);

  // Unsaved-input tracking (same rules as the live refresh, but without the short expiry).
  useEffect(() => {
    const tracker = dirty.current;
    const onFieldFocused = (event: Event) => {
      if (!event.isTrusted) return;
      const target = event.target as BusyElementLike | null;
      if (target) tracker.rememberInitial(target);
    };
    const onFieldChanged = (event: Event) => {
      if (!event.isTrusted) return;
      const target = event.target as BusyElementLike | null;
      if (target) tracker.markChanged(target, Date.now());
    };
    const onFormDone = (event: Event) => tracker.markSubmitted(event.target);
    document.addEventListener("focusin", onFieldFocused, true);
    document.addEventListener("input", onFieldChanged, true);
    document.addEventListener("change", onFieldChanged, true);
    document.addEventListener("submit", onFormDone, true);
    document.addEventListener("reset", onFormDone, true);
    return () => {
      document.removeEventListener("focusin", onFieldFocused, true);
      document.removeEventListener("input", onFieldChanged, true);
      document.removeEventListener("change", onFieldChanged, true);
      document.removeEventListener("submit", onFormDone, true);
      document.removeEventListener("reset", onFormDone, true);
      tracker.clear();
    };
  }, []);

  const reason = update.reason;

  const tryAutoReload = useCallback(() => {
    if (!reason) return;
    const now = Date.now();
    const ok = shouldAutoReload({
      reason,
      busy:
        isUserBusy(document, dirty.current, now, latch.current) || hasUnsavedRowEdits(),
      hidden: document.visibilityState === "hidden",
      idleMs: msSinceUserActivity(now),
      online: navigator.onLine !== false,
      kiosk,
      lastAutoReloadAt: readLastAutoReloadAt(),
      now,
    });
    if (ok) reloadForUpdate({ automatic: true });
  }, [kiosk, reason]);

  useEffect(() => {
    if (!reason) return;
    const timer = window.setInterval(tryAutoReload, AUTO_RELOAD_CHECK_MS);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") tryAutoReload();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reason, tryAutoReload]);

  if (kiosk || !reason) return null;
  // "Later" hides the version notice until something fails; an action failure always shows.
  if (reason === "version" && dismissedAt !== null) return null;

  const isAction = reason === "action";
  return (
    <div
      role={isAction ? "alert" : "status"}
      aria-live={isAction ? "assertive" : "polite"}
      data-app-update-bar={reason}
      className={cn(
        "sticky top-0 z-40 mb-3 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-sm",
        isAction
          ? "border-destructive/40 bg-destructive/10 text-destructive dark:text-red-300"
          : "border-sky-500/40 bg-sky-500/10 text-sky-900 dark:text-sky-100"
      )}
    >
      <RefreshCw className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{isAction ? t("actionFailed") : t("available")}</span>
      <Button type="button" size="sm" onClick={() => reloadForUpdate({ automatic: false })}>
        {t("refresh")}
      </Button>
      {!isAction ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={t("later")}
          title={t("later")}
          onClick={() => setDismissedAt(Date.now())}
        >
          <X className="size-4" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
