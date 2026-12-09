"use client";

import { Eye, MessageSquareReply, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { toast } from "sonner";

import {
  clearCallLogUnderReviewAction,
  setCallLogUnderReviewAction,
} from "@/lib/actions/call-log-under-review";
import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import {
  roleMayUseCallLogCsActions,
  viewerMayClearCallLogUnderReview,
} from "@/lib/notifications/call-log-reply-types";
import { Button } from "@/components/ui/button";
import { notifyInboxLocalMutation } from "@/lib/notifications/inbox-live-coordinator";
import { cn } from "@/lib/utils";

export function callLogCsActionsVisible(input: {
  reply: CallLogReplyInfo | null | undefined;
  viewerId: string;
  viewerRole: string;
  onReply?: (() => void) | undefined;
}): boolean {
  if (!input.reply) return false;

  const canCsAct = roleMayUseCallLogCsActions(input.viewerRole);
  const showReply =
    canCsAct &&
    input.onReply != null &&
    (input.reply.kind === "awaiting_cs_reply" ||
      input.reply.kind === "under_review");
  const showUnderReview = canCsAct && input.reply.kind === "awaiting_cs_reply";
  const showUndo =
    input.reply.kind === "under_review" &&
    viewerMayClearCallLogUnderReview({
      viewerId: input.viewerId,
      viewerRole: input.viewerRole,
      underReviewByUserId: input.reply.underReviewByUserId,
    });

  return showReply || showUnderReview || showUndo;
}

export function CallLogCsActions({
  ticketId,
  reply,
  viewerId,
  viewerRole,
  onReply,
  className,
  layout = "row",
}: {
  ticketId: string;
  reply: CallLogReplyInfo | null | undefined;
  viewerId: string;
  viewerRole: string;
  onReply?: () => void;
  className?: string;
  layout?: "row" | "stack";
}) {
  const t = useTranslations("activityNotifications.callLogReply");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (
    !callLogCsActionsVisible({ reply, viewerId, viewerRole, onReply })
  ) {
    return null;
  }

  const canCsAct = roleMayUseCallLogCsActions(viewerRole);
  const showReply =
    canCsAct &&
    onReply != null &&
    (reply!.kind === "awaiting_cs_reply" || reply!.kind === "under_review");
  const showUnderReview = canCsAct && reply!.kind === "awaiting_cs_reply";
  const showUndo =
    reply!.kind === "under_review" &&
    viewerMayClearCallLogUnderReview({
      viewerId,
      viewerRole,
      underReviewByUserId: reply!.underReviewByUserId,
    });

  const run = (fn: () => Promise<{ success: boolean; error?: string }>) => {
    startTransition(async () => {
      const result = await fn();
      if (!result.success) {
        toast.error(result.error ?? t("actionFailed"));
        return;
      }
      toast.success(t("actionSaved"));
      notifyInboxLocalMutation();
      router.refresh();
    });
  };

  return (
    <div
      className={cn(
        "flex flex-wrap justify-end gap-2",
        layout === "stack" && "w-full flex-col sm:flex-row",
        className
      )}
    >
      {showUnderReview ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5 border-sky-500/40 bg-sky-500/10 text-sky-900 hover:bg-sky-500/20 dark:text-sky-100"
          disabled={pending}
          onClick={() => run(() => setCallLogUnderReviewAction({ ticketId }))}
        >
          <Eye className="size-4 shrink-0" aria-hidden />
          {t("underReviewButton")}
        </Button>
      ) : null}
      {showUndo ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => clearCallLogUnderReviewAction({ ticketId }))}
        >
          <Undo2 className="size-4 shrink-0" aria-hidden />
          {t("clearUnderReviewButton")}
        </Button>
      ) : null}
      {showReply ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5 border-sky-500/40 bg-sky-500/10 text-sky-900 hover:bg-sky-500/20 dark:text-sky-100"
          disabled={pending}
          onClick={onReply}
        >
          <MessageSquareReply className="size-4 shrink-0" aria-hidden />
          {t("replyButton")}
        </Button>
      ) : null}
    </div>
  );
}