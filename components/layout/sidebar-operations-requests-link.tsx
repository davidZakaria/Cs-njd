"use client";

import { Inbox } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

import { getUnreadOperationsArchiveFileInboxCountAction } from "@/lib/actions/archive-file-request";
import { useVisiblePoll } from "@/hooks/use-visible-poll";
import type { LiveTopic } from "@/lib/live/live-events";

const REQUEST_LIVE_TOPICS: readonly LiveTopic[] = ["request"];
import { Badge } from "@/components/ui/badge";
import {
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export function SidebarOperationsRequestsLink() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const href = "/operations/requests";
  const active = pathname === href || pathname.startsWith(`${href}/`);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    const count = await getUnreadOperationsArchiveFileInboxCountAction();
    setUnreadCount(count);
  }, []);

  // Read on mount and whenever the user navigates...
  useEffect(() => {
    let cancelled = false;

    async function loadOnNavigate() {
      const count = await getUnreadOperationsArchiveFileInboxCountAction();
      if (!cancelled) setUnreadCount(count);
    }

    void loadOnNavigate();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  // ...and keep it live every 15s while the tab is visible (and on focus).
  useVisiblePoll(load, { liveTopics: REQUEST_LIVE_TOPICS });

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        className={cn(
          "rounded-lg [dir=rtl]:flex-row-reverse",
          active && "bg-primary/10"
        )}
        render={<Link href={href} />}
      >
        <Inbox className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate">{t("operationsRequests")}</span>
        {unreadCount > 0 ? (
          <Badge
            variant="destructive"
            className="ms-auto h-5 min-w-5 justify-center px-1 text-[10px]"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </Badge>
        ) : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
