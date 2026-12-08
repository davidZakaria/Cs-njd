"use client";

import type { Role } from "@prisma/client";
import { useTranslations } from "next-intl";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ROLE_MESSAGE_KEYS: Record<Role, string> = {
  CS_AGENT: "roles.csAgent",
  COMMUNITY_MANAGEMENT: "roles.communityManagement",
  ENGINEER: "roles.engineer",
  OPERATIONS: "roles.operations",
  LEGAL: "roles.legal",
  FINANCE: "roles.finance",
  MANAGEMENT: "roles.management",
  DISPLAY: "roles.display",
  SUPER_ADMIN: "roles.superAdmin",
};

export function UserRoleSelect({
  id,
  value,
  onChange,
  disabled,
  isSuperAdmin,
}: {
  id: string;
  value: Role;
  onChange: (role: Role) => void;
  disabled?: boolean;
  isSuperAdmin: boolean;
}) {
  const t = useTranslations("users");

  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Role)}
      disabled={disabled}
    >
      <SelectTrigger id={id}>
        <SelectValue>{t(ROLE_MESSAGE_KEYS[value])}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="CS_AGENT">{t("roles.csAgent")}</SelectItem>
        <SelectItem value="COMMUNITY_MANAGEMENT">
          {t("roles.communityManagement")}
        </SelectItem>
        <SelectItem value="ENGINEER">{t("roles.engineer")}</SelectItem>
        <SelectItem value="OPERATIONS">{t("roles.operations")}</SelectItem>
        <SelectItem value="LEGAL">{t("roles.legal")}</SelectItem>
        <SelectItem value="FINANCE">{t("roles.finance")}</SelectItem>
        {isSuperAdmin ? (
          <>
            <SelectItem value="MANAGEMENT">{t("roles.management")}</SelectItem>
            <SelectItem value="DISPLAY">{t("roles.display")}</SelectItem>
            <SelectItem value="SUPER_ADMIN">{t("roles.superAdmin")}</SelectItem>
          </>
        ) : null}
      </SelectContent>
    </Select>
  );
}
