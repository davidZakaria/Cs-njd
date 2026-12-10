"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import {
  cancelUnitRequestAction,
  deleteUnitRequestAction,
} from "@/lib/actions/unit-requests";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export function UnitRequestCancelDeleteControls({
  requestId,
  canCancel,
  canDelete,
  onSuccess,
  afterDelete = "refresh",
  disabled,
  className,
}: {
  requestId: string;
  canCancel: boolean;
  canDelete: boolean;
  onSuccess?: () => void;
  afterDelete?:
    | "refresh"
    | { redirectTo: string; navigate: (href: string) => void };
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("requests.detail");
  const [pending, startTransition] = useTransition();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");

  const run = (fn: () => Promise<{ success: boolean; error?: string }>) => {
    startTransition(async () => {
      const result = await fn();
      if (result.success) {
        toast.success(t("saved"));
        onSuccess?.();
      } else {
        toast.error(result.error ?? t("failed"));
      }
    });
  };

  const controlsDisabled = disabled || pending;

  if (!canCancel && !canDelete) {
    return null;
  }

  return (
    <div className={className ?? "flex flex-wrap gap-2"}>
      {canCancel ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={controlsDisabled}
          onClick={() => run(() => cancelUnitRequestAction({ requestId }))}
        >
          {t("cancel")}
        </Button>
      ) : null}
      {canDelete ? (
        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogTrigger
            render={
              <Button variant="destructive" size="sm" disabled={controlsDisabled} />
            }
          >
            {t("delete")}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("deleteConfirmTitle")}</DialogTitle>
              <DialogDescription>{t("deleteConfirmBody")}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`delete-reason-${requestId}`}>
                {t("deleteReasonLabel")}
              </Label>
              <Textarea
                id={`delete-reason-${requestId}`}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder={t("deleteReasonPlaceholder")}
                maxLength={500}
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setDeleteDialogOpen(false)}
                disabled={controlsDisabled}
              >
                {t("cancelEdit")}
              </Button>
              <Button
                variant="destructive"
                disabled={controlsDisabled}
                onClick={() => {
                  startTransition(async () => {
                    const result = await deleteUnitRequestAction({
                      requestId,
                      reason: deleteReason || undefined,
                    });
                    if (result.success) {
                      toast.success(t("deleted"));
                      setDeleteDialogOpen(false);
                      setDeleteReason("");
                      if (typeof afterDelete === "object") {
                        afterDelete.navigate(afterDelete.redirectTo);
                      } else {
                        onSuccess?.();
                      }
                    } else {
                      toast.error(
                        "error" in result ? result.error : t("failed")
                      );
                    }
                  });
                }}
              >
                {t("deleteConfirmButton")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}