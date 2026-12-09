import * as React from "react";

import { cn } from "@/lib/utils";
import type { StatusTone } from "@/lib/ui/status-tone";

const toneClasses: Record<StatusTone, { pill: string; dot: string }> = {
  success: {
    pill: "bg-(--status-success-bg) text-(--status-success-fg)",
    dot: "bg-(--status-success-dot)",
  },
  warning: {
    pill: "bg-(--status-warning-bg) text-(--status-warning-fg)",
    dot: "bg-(--status-warning-dot)",
  },
  info: {
    pill: "bg-(--status-info-bg) text-(--status-info-fg)",
    dot: "bg-(--status-info-dot)",
  },
  legal: {
    pill: "bg-(--status-legal-bg) text-(--status-legal-fg)",
    dot: "bg-(--status-legal-dot)",
  },
  danger: {
    pill: "bg-(--status-danger-bg) text-(--status-danger-fg)",
    dot: "bg-(--status-danger-dot)",
  },
  neutral: {
    pill: "bg-(--status-neutral-bg) text-(--status-neutral-fg)",
    dot: "bg-(--status-neutral-dot)",
  },
};

/**
 * Status pill with a coloured dot. Text always comes from the caller (already
 * translated), so no wording lives here.
 */
export function StatusPill({
  tone,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { tone: StatusTone }) {
  const classes = toneClasses[tone];
  return (
    <span
      data-slot="status-pill"
      data-tone={tone}
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        classes.pill,
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", classes.dot)}
      />
      {children}
    </span>
  );
}
