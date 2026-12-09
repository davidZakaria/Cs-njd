"use client";

import { Hourglass } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

import {
  computeWaitingAge,
  WAITING_AGE_TICK_MS,
  type WaitingAgeLevel,
} from "@/lib/work-age/waiting-age";
import { cn } from "@/lib/utils";

/* One shared minute ticker for every badge on the page. */
const tickListeners = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | null = null;
let tickNow = 0;

function subscribeTick(listener: () => void) {
  tickListeners.add(listener);
  if (!tickTimer) {
    tickNow = Date.now();
    tickTimer = setInterval(() => {
      tickNow = Date.now();
      for (const l of [...tickListeners]) l();
    }, WAITING_AGE_TICK_MS);
  }
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0 && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };
}

function getTickSnapshot() {
  if (!tickNow) tickNow = Date.now();
  return tickNow;
}

/** Server render shows nothing, so the age never mismatches during hydration. */
function getServerTickSnapshot() {
  return 0;
}

const LEVEL_CLASSES: Record<WaitingAgeLevel, string> = {
  fresh: "border-border bg-muted/60 text-muted-foreground",
  amber:
    "border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-200",
  red: "border-red-500/50 bg-red-500/15 text-red-800 dark:text-red-300",
};

/**
 * Small "3d" pill: how long an open case or an unanswered call log has waited.
 * Amber after WAITING_AGE_AMBER_HOURS, red after WAITING_AGE_RED_HOURS.
 */
export function WaitingAgeBadge({
  since,
  className,
}: {
  since: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations("waitingAge");
  const now = useSyncExternalStore(subscribeTick, getTickSnapshot, getServerTickSnapshot);
  if (!now) return null;
  const age = computeWaitingAge(since, now);
  if (!age) return null;
  const short = t(age.unit, { count: age.value });
  const label = t("label", { age: short });
  return (
    <span
      data-waiting-age={age.level}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums",
        LEVEL_CLASSES[age.level],
        className
      )}
    >
      <Hourglass className="size-3 shrink-0" aria-hidden />
      <span aria-hidden>{short}</span>
    </span>
  );
}
