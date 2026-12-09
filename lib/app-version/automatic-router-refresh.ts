/**
 * Guards automatic `router.refresh()` while this tab is stale after a deploy.
 *
 * Next.js may hard-navigate when RSC build ids differ, which bypasses dirty/busy checks.
 * AppUpdateBar owns user-visible reload once an update is known; background refresh must stop.
 */
import { AUTOMATIC_REFRESH_VERSION_RECHECK_MS } from "@/lib/app-version/app-version";
import {
  checkServerVersion,
  getLastVersionCheckAt,
  isUpdateAvailable,
} from "@/lib/app-version/version-client";

export { isUpdateAvailable };

/** Synchronous gate — true when any automatic router.refresh() must not run. */
export function shouldBlockAutomaticRouterRefresh(
  updateAvailable: boolean = isUpdateAvailable()
): boolean {
  return updateAvailable;
}

/**
 * Whether an automatic background refresh may call router.refresh() now.
 * Reuses the shared update store (headers, SSE ready, AppUpdateBar polls) and may
 * hit /api/version when the last check is stale.
 */
export async function canRunAutomaticRouterRefresh(): Promise<boolean> {
  if (shouldBlockAutomaticRouterRefresh()) return false;
  const now = Date.now();
  const lastCheckAt = getLastVersionCheckAt();
  if (
    lastCheckAt === null ||
    now - lastCheckAt >= AUTOMATIC_REFRESH_VERSION_RECHECK_MS
  ) {
    const check = await checkServerVersion({ force: true });
    if (!check.success) return false;
  }
  return !shouldBlockAutomaticRouterRefresh();
}
