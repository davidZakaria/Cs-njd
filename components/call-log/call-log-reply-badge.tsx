"use client";

import { Check, Clock, Eye } from "lucide-react";
import { useTranslations } from "next-intl";

import { CallLogRepliedBadgeLabel } from "@/components/call-log/call-log-replied-badge-label";
import { CallLogUnderReviewBadgeLabel } from "@/components/call-log/call-log-under-review-badge-label";
import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import { formatDisplayDateTime } from "@/lib/format/datetime";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function CallLogReplyBadge({
  reply,
  locale,
  className,
}: {
  reply: CallLogReplyInfo;
  locale: string;
  className?: string;
}) {
  const t = useTranslations("activityNotifications.callLogReply");

  if (reply.kind === "cs_replied" && reply.agentName && reply.repliedAt) {
    const time = formatDisplayDateTime(reply.repliedAt, locale);
    return (
      <Badge
        variant="success"
        className={cn("font-normal", className)}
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
        variant="info"
        className={cn("font-normal", className)}
      >
        <Eye className="size-3 shrink-0" aria-hidden />
        <span className="min-w-0 whitespace-normal">
          <CallLogUnderReviewBadgeLabel agent={reply.agentName} time={time} />
        </span>
      </Badge>
    );
  }

  const label = t("awaitingReply");
  return (
    <Badge
      variant="warning"
      title={label}
      className={cn("font-normal", className)}
    >
      <Clock className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 whitespace-normal">{label}</span>
    </Badge>
  );
}
