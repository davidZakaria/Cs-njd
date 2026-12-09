"use client";

import { Bell } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

import { useInboxLivePoll } from "@/hooks/use-inbox-live-poll";
import { Badge } from "@/components/ui/badge";
import {
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export function SidebarActivityNotificationsLink() {
  const tNav = useTranslations("nav");
  const tInbox = useTranslations("activityNotifications");
  const pathname = usePathname();
  const href = "/notifications";
  const active =
    pathname === href || pathname.startsWith(`${href}/`);
  const locale = useLocale();
  const [unreadCount, setUnreadCount] = useState(0);
  const onNotificationsPage = active;

  const pollMode = useMemo(
    () => (onNotificationsPage ? "listen-only" : "counts"),
    [onNotificationsPage]
  );

  useInboxLivePoll(
    locale,
    () => {
      /* full snapshots are delivered via onCounts when listen-only */
    },
    {
      mode: pollMode,
      onCounts: (snapshot) => {
        setUnreadCount(snapshot.unreadCounts.total);
      },
    }
  );

  const display =
    unreadCount > 99 ? "99+" : unreadCount > 0 ? String(unreadCount) : null;
  const unreadLabel =
    display !== null
      ? tInbox("tabUnreadBadgeLabel", { count: display })
      : undefined;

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
        <span className="flex-1 truncate">{tNav("activityNotifications")}</span>
        {display !== null ? (
          <Badge
            variant="destructive"
            className="ms-auto h-5 min-w-5 justify-center px-1 text-[10px]"
            title={unreadLabel}
            aria-label={unreadLabel}
          >
            {display}
          </Badge>
        ) : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
