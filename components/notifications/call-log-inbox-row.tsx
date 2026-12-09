"use client";

import { Phone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  CallLogCsActions,
  callLogCsActionsVisible,
} from "@/components/call-log/call-log-cs-actions";
import { CallLogReplyBadge } from "@/components/call-log/call-log-reply-badge";
import type { ActivityNotificationItem } from "@/lib/actions/notifications";
import { formatDateTime, formatDisplayDateTime } from "@/lib/format/datetime";
import { formatRelativeActivityTime } from "@/lib/format/relative-time";
import { roleShowsCallLogReplyStatus } from "@/lib/notifications/call-log-reply-types";
import { cn } from "@/lib/utils";

export function CallLogInboxRow({
  item,
  pending,
  viewerRole,
  viewerUserId,
  onItemClick,
  onReplyToCall,
}: {
  item: ActivityNotificationItem;
  pending: boolean;
  viewerRole: string;
  viewerUserId: string;
  onItemClick: () => void;
  onReplyToCall?: (ticketId: string, unitLink: string | null) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("activityNotifications");
  const display = item.callLogDisplay;
  const showReplyBadge =
    roleShowsCallLogReplyStatus(viewerRole) && item.callLogReply != null;

  const fullTime = formatDateTime(item.createdAt, locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const relative = formatRelativeActivityTime(item.createdAt, locale);

  return (
    <li>
      <div
        className={cn(
          "group flex w-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 text-start shadow-card transition-shadow duration-200 hover:shadow-raised sm:flex-row sm:items-stretch sm:p-4",
          !item.isRead &&
            "border-s-[3px] border-s-gold bg-gold-soft/20 ps-[calc(0.75rem-1px)] sm:ps-[calc(1rem-1px)]"
        )}
      >
        <button
          type="button"
          disabled={pending}
          onClick={onItemClick}
          className="flex min-w-0 flex-1 gap-3 text-start transition-colors hover:opacity-90"
        >
          <div
            className={cn(
              "relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary",
              !item.isRead && "bg-primary/15"
            )}
          >
            <Phone className="size-4" aria-hidden />
            {!item.isRead ? (
              <span className="absolute -start-0.5 -top-0.5 size-2 rounded-full bg-gold ring-2 ring-card" />
            ) : null}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {display ? (
                <>
                  <span className="break-words text-sm font-semibold leading-snug text-foreground">
                    {display.unitCode}
                    <span className="font-normal text-muted-foreground">
                      {" · "}
                      {display.projectName}
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {display.clientName}
                  </span>
                </>
              ) : (
                <span className="text-sm font-semibold">{item.title}</span>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              {display ? (
                <>
                  {t("loggedBy", { name: display.loggerName })}{" "}
                  <time
                    dateTime={item.createdAt}
                    title={fullTime}
                    className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2"
                  >
                    {relative}
                  </time>
                </>
              ) : (
                <time dateTime={item.createdAt} title={fullTime}>
                  {relative}
                </time>
              )}
            </p>

            {display?.notesSnippet ? (
              <blockquote className="line-clamp-2 border-s-2 border-border/80 ps-2 text-sm leading-snug text-foreground">
                {display.notesSnippet}
              </blockquote>
            ) : !display ? (
              <p className="line-clamp-2 text-sm text-foreground">{item.message}</p>
            ) : null}
          </div>
        </button>

        <div className="flex w-full min-w-0 flex-col items-stretch gap-2 sm:w-auto sm:min-w-[12rem] sm:shrink-0 sm:pt-0.5">
          {showReplyBadge && item.callLogReply ? (
            <CallLogReplyBadge
              reply={item.callLogReply}
              locale={locale}
              waitingSince={item.createdAt}
              className="h-auto min-h-5 w-full max-w-full justify-start text-start leading-snug"
            />
          ) : null}
          {item.callLogTicketId &&
          callLogCsActionsVisible({
            reply: item.callLogReply,
            viewerId: viewerUserId,
            viewerRole,
            onReply: onReplyToCall
              ? () => onReplyToCall(item.callLogTicketId!, item.link ?? null)
              : undefined,
          }) ? (
            <CallLogCsActions
              ticketId={item.callLogTicketId}
              reply={item.callLogReply}
              viewerId={viewerUserId}
              viewerRole={viewerRole}
              layout="stack"
              onReply={
                onReplyToCall
                  ? () =>
                      onReplyToCall(item.callLogTicketId!, item.link ?? null)
                  : undefined
              }
            />
          ) : null}
        </div>
      </div>
    </li>
  );
}
