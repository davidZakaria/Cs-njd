"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import type { ActivityNotificationItem } from "@/lib/actions/notifications";
import { CallLogInboxRow } from "@/components/notifications/call-log-inbox-row";
import { roleShowsCallLogReplyStatus } from "@/lib/notifications/call-log-reply-types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CallLogInboxFilter = "all" | "awaiting_cs_reply" | "under_review";

function matchesFilter(
  item: ActivityNotificationItem,
  filter: CallLogInboxFilter
): boolean {
  if (filter === "all") return true;
  if (!item.callLogReply) {
    return filter === "awaiting_cs_reply";
  }
  return item.callLogReply.kind === filter;
}

export function CallLogInboxList({
  items,
  pending,
  viewerRole,
  viewerUserId,
  onItemClick,
  onReplyToCall,
}: {
  items: ActivityNotificationItem[];
  pending: boolean;
  viewerRole: string;
  viewerUserId: string;
  onItemClick: (item: ActivityNotificationItem) => void;
  onReplyToCall?: (ticketId: string, unitLink: string | null) => void;
}) {
  const t = useTranslations("activityNotifications.callLogFilters");
  const [filter, setFilter] = useState<CallLogInboxFilter>("all");

  const showFilters = roleShowsCallLogReplyStatus(viewerRole);

  const counts = useMemo(() => {
    let awaiting = 0;
    let underReview = 0;
    for (const item of items) {
      if (item.callLogReply?.kind === "awaiting_cs_reply") awaiting += 1;
      if (item.callLogReply?.kind === "under_review") underReview += 1;
    }
    return {
      all: items.length,
      awaiting_cs_reply: awaiting,
      under_review: underReview,
    };
  }, [items]);

  const filtered = useMemo(
    () => items.filter((item) => matchesFilter(item, filter)),
    [items, filter]
  );

  const chips: Array<{ key: CallLogInboxFilter; count: number }> = [
    { key: "all", count: counts.all },
    { key: "awaiting_cs_reply", count: counts.awaiting_cs_reply },
    { key: "under_review", count: counts.under_review },
  ];

  return (
    <div className="space-y-3">
      {showFilters ? (
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <Button
              key={chip.key}
              type="button"
              size="sm"
              variant={filter === chip.key ? "default" : "outline"}
              className={cn("h-8 rounded-full px-3 text-xs")}
              onClick={() => setFilter(chip.key)}
            >
              {t(chip.key)}
              <span className="ms-1.5 tabular-nums text-[10px] opacity-80">
                {chip.count}
              </span>
            </Button>
          ))}
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {t("emptyFilter")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((item) => (
            <CallLogInboxRow
              key={item.id}
              item={item}
              pending={pending}
              viewerRole={viewerRole}
              viewerUserId={viewerUserId}
              onItemClick={() => onItemClick(item)}
              onReplyToCall={onReplyToCall}
            />
          ))}
        </ul>
      )}
    </div>
  );
}