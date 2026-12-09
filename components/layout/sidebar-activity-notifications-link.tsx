"use client";

import { Bell } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

import { useInboxLivePoll } from "@/hooks/use-inbox-live-poll";
import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import { Badge } from "@/components/ui/badge";
import {
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export function SidebarActivityNotificationsLink() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const href = "/notifications";
  const active =
    pathname === href || pathname.startsWith(`${href}/`);
  const locale = useLocale();
  const [unreadCount, setUnreadCount] = useState(0);

  // Same snapshot the Notifications page polls, so the sidebar badge and the
  // inbox tab badges always agree. 15s while visible, plus on focus / visible.
  const applySnapshot = useCallback((snapshot: InboxSnapshot) => {
    setUnreadCount(snapshot.unreadCounts.total);
  }, []);
  useInboxLivePoll(locale, applySnapshot);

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
        <Bell className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate">{t("activityNotifications")}</span>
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