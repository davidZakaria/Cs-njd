"use client";

import { useTranslations } from "next-intl";

export function CallLogUnderReviewBadgeLabel({
  agent,
  time,
}: {
  agent: string;
  time: string;
}) {
  const t = useTranslations("activityNotifications.callLogReply");

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5">
      <span>{t("underReviewBadgeLead")}</span>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <bdi className="font-medium">{agent}</bdi>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <bdi dir="ltr" className="tabular-nums">
        {time}
      </bdi>
    </span>
  );
}