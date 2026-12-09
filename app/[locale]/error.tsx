"use client";

import { useEffect } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { reloadForUpdate } from "@/lib/app-version/reload-place";
import { getUpdateState } from "@/lib/app-version/version-client";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");
  const tUpdate = useTranslations("appUpdate");

  useEffect(() => {
    console.error(error);
  }, [error]);

  // A tab left open across a deploy called a server action that no longer exists.
  // "Try again" would fail the same way; only a reload fixes it.
  const staleTab =
    unstable_isUnrecognizedActionError(error) || getUpdateState().reason === "action";
  if (staleTab) {
    return (
      <div
        className="flex min-h-[60vh] flex-col items-center justify-center gap-6 p-6 text-center"
        data-app-update-bar="action"
      >
        <p className="max-w-md text-muted-foreground">{tUpdate("actionFailed")}</p>
        <Button type="button" onClick={() => reloadForUpdate({ automatic: false })}>
          {tUpdate("refresh")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="max-w-md text-muted-foreground">{t("description")}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button type="button" onClick={() => reset()}>
          {t("tryAgain")}
        </Button>
        <Link href="/dashboard" className={cn(buttonVariants({ variant: "outline" }))}>
          {t("returnDashboard")}
        </Link>
      </div>
    </div>
  );
}
