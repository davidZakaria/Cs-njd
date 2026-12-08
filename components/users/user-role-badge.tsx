import type { Role } from "@prisma/client";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const roleStyles: Record<Role, string> = {
  SUPER_ADMIN:
    "border-amber-200/80 bg-gradient-to-r from-violet-500/15 to-amber-500/15 text-violet-800 dark:border-violet-500/30 dark:from-violet-500/20 dark:to-amber-500/20 dark:text-violet-200",
  MANAGEMENT:
    "border-blue-200/80 bg-blue-500/10 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200",
  CS_AGENT:
    "border-slate-200/80 bg-slate-500/10 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/15 dark:text-slate-200",
  COMMUNITY_MANAGEMENT:
    "border-teal-200/80 bg-teal-500/10 text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-200",
  ENGINEER:
    "border-orange-200/80 bg-orange-500/10 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-200",
  OPERATIONS:
    "border-indigo-200/80 bg-indigo-500/10 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200",
  LEGAL:
    "border-purple-200/80 bg-purple-500/10 text-purple-900 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-100",
  FINANCE:
    "border-emerald-200/80 bg-emerald-500/10 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-100",
  DISPLAY:
    "border-cyan-200/80 bg-cyan-500/10 text-cyan-900 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-100",
};

export function UserRoleBadge({ role }: { role: Role }) {
  const t = useTranslations("users");

  const label =
    role === "SUPER_ADMIN"
      ? t("roles.superAdmin")
      : role === "MANAGEMENT"
        ? t("roles.management")
        : role === "ENGINEER"
          ? t("roles.engineer")
          : role === "COMMUNITY_MANAGEMENT"
            ? t("roles.communityManagement")
            : role === "OPERATIONS"
              ? t("roles.operations")
              : role === "LEGAL"
                ? t("roles.legal")
                : role === "FINANCE"
                  ? t("roles.finance")
                  : role === "DISPLAY"
                    ? t("roles.display")
                    : t("roles.csAgent");

  return (
    <Badge
      variant="outline"
      className={cn("font-medium shadow-sm", roleStyles[role])}
    >
      {label}
    </Badge>
  );
}
