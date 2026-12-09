"use client";

import { useCallback, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

import {
  markActivityNotificationAsRead,
  markAllActivityNotificationsAsRead,
  type ActivityNotificationItem,
  type InboxUnreadCounts,
} from "@/lib/actions/notifications";
import { useInboxLivePoll } from "@/hooks/use-inbox-live-poll";
import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import {
  inboxTabQueryParam,
  VISIBLE_ACTIVITY_INBOX_TABS,
  type InboxTabKey,
} from "@/lib/notifications/inbox-types";
import { CallLogInboxList } from "@/components/notifications/call-log-inbox-list";
import { formatDateTime } from "@/lib/format/datetime";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const TAB_KEYS = VISIBLE_ACTIVITY_INBOX_TABS;

function TabCountBadge({ count }: { count: number }) {
  const t = useTranslations("activityNotifications");
  if (count <= 0) return null;
  const display = count > 99 ? "99+" : String(count);
  const unreadLabel = t("tabUnreadBadgeLabel", { count: display });
  return (
    <span
      className="ms-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive/90 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-destructive-foreground"
      title={unreadLabel}
      aria-label={unreadLabel}
    >
      {display}
    </span>
  );
}

export function NotificationsInbox({
  initialTab,
  initialItemsByTab,
  initialUnreadCounts,
  viewerRole,
  viewerUserId,
}: {
  initialTab: InboxTabKey;
  initialItemsByTab: Record<InboxTabKey, ActivityNotificationItem[]>;
  initialUnreadCounts: InboxUnreadCounts;
  viewerRole: string;
  viewerUserId: string;
}) {
  const t = useTranslations("activityNotifications");
  const locale = useLocale();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<InboxTabKey>(initialTab);
  const [itemsByTab, setItemsByTab] = useState(initialItemsByTab);
  const [unreadCounts, setUnreadCounts] = useState(initialUnreadCounts);
  const [pending, startTransition] = useTransition();

  const applySnapshot = useCallback((snapshot: InboxSnapshot) => {
    setItemsByTab((prev) => ({
      ...prev,
      callLogs: snapshot.itemsByTab.callLogs,
      requestsAndFiles: snapshot.itemsByTab.requestsAndFiles,
    }));
    setUnreadCounts(snapshot.unreadCounts);
  }, []);

  // Live updates: 15s while visible, plus immediately on focus / tab visible.
  // Failures keep the last good list instead of clearing it.
  const { afterInboxMarkRead } = useInboxLivePoll(locale, applySnapshot, {
    mode: "full",
  });

  function switchTab(tab: InboxTabKey) {
    setActiveTab(tab);
    router.replace(`/notifications?tab=${inboxTabQueryParam(tab)}`);
  }

  function handleMarkAllRead(tab: InboxTabKey) {
    // Update only this list and its badge right away; the server action no longer
    // re-renders the page, and the coordinator's single follow-up poll confirms (or, if
    // the action failed, restores) the real state for the list, the tabs and the sidebar.
    const countKey = tab === "callLogs" ? "callLogs" : "requestsAndFiles";
    setUnreadCounts((prev) => ({ ...prev, [countKey]: 0 }));
    setItemsByTab((prev) => ({
      ...prev,
      [tab]: prev[tab].map((item) => (item.isRead ? item : { ...item, isRead: true })),
    }));
    startTransition(async () => {
      try {
        await markAllActivityNotificationsAsRead(tab);
      } catch {
        // Failed (e.g. a tab left open across a deploy: the update bar explains it).
        // The follow-up poll below puts back the real unread state.
      } finally {
        afterInboxMarkRead();
      }
    });
  }

  function handleItemClick(item: ActivityNotificationItem) {
    startTransition(async () => {
      if (!item.isRead) {
        const result = await markActivityNotificationAsRead(item.id);
        if (result.success) {
          afterInboxMarkRead();
        }
      }
      if (item.link) {
        router.push(item.link);
      }
    });
  }

  function renderList(tab: InboxTabKey) {
    const items = itemsByTab[tab];
    const emptyKey =
      tab === "callLogs" ? "emptyCallLogs" : "emptyRequestsAndFiles";

    if (tab === "callLogs" && items.length > 0) {
      return (
        <CallLogInboxList
          items={items}
          pending={pending}
          viewerRole={viewerRole}
          viewerUserId={viewerUserId}
          onItemClick={handleItemClick}
          onReplyToCall={(ticketId, unitLink) => {
            startTransition(async () => {
              if (unitLink) router.push(unitLink);
            });
          }}
        />
      );
    }

    if (items.length === 0) {
      return (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {t(emptyKey)}
        </p>
      );
    }

    return (
      <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              disabled={pending}
              onClick={() => handleItemClick(item)}
              className={cn(
                "flex w-full flex-col gap-1 px-4 py-3 text-start transition-colors hover:bg-muted/40",
                !item.isRead && "bg-primary/5"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <span
                  className={cn(
                    "text-sm font-medium leading-snug",
                    !item.isRead && "font-semibold"
                  )}
                >
                  {item.title}
                </span>
                <time
                  className="shrink-0 text-xs text-muted-foreground"
                  dateTime={item.createdAt}
                >
                  {formatDateTime(item.createdAt, locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
              </div>
              <p className="text-sm text-muted-foreground">{item.message}</p>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card className="shadow-sm">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-xl">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs
          value={activeTab}
          onValueChange={(value) => switchTab(value as InboxTabKey)}
        >
          <TabsList className="mb-4 h-auto w-full flex-wrap justify-start gap-1">
            {TAB_KEYS.map((tab) => (
              <TabsTrigger key={tab} value={tab} className="text-xs sm:text-sm">
                {t(`tabs.${tab}`)}
                <TabCountBadge
                  count={
                    tab === "callLogs"
                      ? unreadCounts.callLogs
                      : unreadCounts.requestsAndFiles
                  }
                />
              </TabsTrigger>
            ))}
          </TabsList>

          {TAB_KEYS.map((tab) => (
            <TabsContent key={tab} value={tab} className="space-y-3">
              {(tab === "callLogs"
                ? unreadCounts.callLogs
                : unreadCounts.requestsAndFiles) > 0 ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => handleMarkAllRead(tab)}
                  >
                    {t("markAllRead")}
                  </Button>
                </div>
              ) : null}
              {renderList(tab)}
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}
