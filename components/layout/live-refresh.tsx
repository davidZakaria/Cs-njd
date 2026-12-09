"use client";

import { usePathname } from "@/i18n/navigation";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { shouldLiveRefreshPath } from "@/lib/live-refresh/live-refresh";

/**
 * Mounted once in the dashboard shell. Keeps the staff pages listed in
 * lib/live-refresh/live-refresh.ts fresh while a tab stays open; renders nothing.
 */
export function LiveRefresh() {
  const pathname = usePathname();
  useLiveRefresh(shouldLiveRefreshPath(pathname));
  return null;
}
