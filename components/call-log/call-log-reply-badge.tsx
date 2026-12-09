"use client";

import { Check, Clock, Eye } from "lucide-react";
import { useTranslations } from "next-intl";

import { CallLogRepliedBadgeLabel } from "@/components/call-log/call-log-replied-badge-label";
import { CallLogUnderReviewBadgeLabel } from "@/components/call-log/call-log-under-review-badge-label";
import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import { formatDisplayDateTime } from "@/lib/format/datetime";
import { Badge } from "@/components/ui/badge";
import { WaitingAgeBadge } from "@/components/work-age/waiting-age-badge";
import { cn } from "@/lib/utils";

export function CallLogReplyBadge({
  reply,
  locale,
  className,
  waitingSince,
}: {
  reply: CallLogReplyInfo;
  locale: string;
  className?: string;
  /** When the call was logged; shows how long it has waited while no CS reply exists. */
  waitingSince?: string | null;
}) {
  const t = useTranslations("activityNotifications.callLogReply");

  if (reply.kind === "cs_replied" && reply.agentName && reply.repliedAt) {
    const time = formatDisplayDateTime(reply.repliedAt, locale);
    return (
      <Badge
        variant="outline"
        className={cn(
          "border-emerald-500/50 bg-emerald-500/10 font-normal text-emerald-800 dark:text-emerald-300",
          className
        )}
      >
        <Check className="size-3 shrink-0" aria-hidden />
        <span className="min-w-0 whitespace-normal">
          <CallLogRepliedBadgeLabel agent={reply.agentName} time={time} />
        </span>
      </Badge>
    );
  }

  if (reply.kind === "under_review" && reply.agentName && reply.repliedAt) {
    const time = formatDisplayDateTime(reply.repliedAt, locale);
    return (
      <Badge
        variant="outline"
        className={cn(
          "border-sky-500/50 bg-sky-500/10 font-normal text-sky-900 dark:text-sky-100",
          className
        )}
      >
        <Eye className="size-3 shrink-0" aria-hidden />
        <span className="min-w-0 whitespace-normal">
          <CallLogUnderReviewBadgeLabel agent={reply.agentName} time={time} />
        </span>
      </Badge>
    );
  }

  const label = t("awaitingReply");
  const badge = (
    <Badge
      variant="outline"
      title={label}
      className={cn(
        "border-amber-500/40 bg-amber-500/10 font-normal text-amber-900 dark:text-amber-200",
        className
      )}
    >
      <Clock className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 whitespace-normal">{label}</span>
    </Badge>
  );
  if (!waitingSince) return badge;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
      {badge}
      <WaitingAgeBadge since={waitingSince} />
    </span>
  );
}
