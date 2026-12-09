"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import type { ActivityNotificationItem } from "@/lib/actions/notifications";
import { CallLogInboxRow } from "@/components/notifications/call-log-inbox-row";
import { roleShowsCallLogReplyStatus } from "@/lib/notifications/call-log-reply-types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  countCallLogInboxFilters,
  matchesCallLogInboxFilter,
  type CallLogInboxFilter,
} from "@/lib/notifications/call-log-inbox-filters";

export type { CallLogInboxFilter };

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

  const counts = useMemo(() => countCallLogInboxFilters(items), [items]);

  const filtered = useMemo(
    () => items.filter((item) => matchesCallLogInboxFilter(item, filter)),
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
