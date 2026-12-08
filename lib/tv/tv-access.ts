import type { Role } from "@prisma/client";

import { isDisplayRole } from "@/lib/auth/display-session";

export const TV_PAGE_ROLES: Role[] = ["DISPLAY", "MANAGEMENT", "SUPER_ADMIN"];

export function canAccessTvPage(role: Role): boolean {
  return TV_PAGE_ROLES.includes(role);
}

export function isTvOnlyRole(role: Role): boolean {
  return isDisplayRole(role);
}

const TV_API_PREFIX = "/api/tv";

export function isTvStatsApiPath(pathname: string): boolean {
  return pathname === `${TV_API_PREFIX}/stats` || pathname.startsWith(`${TV_API_PREFIX}/`);
}

const DISPLAY_ALLOWED_API_PREFIXES = [
  "/api/auth",
  "/api/tv",
] as const;

export function displayRoleMayAccessApi(pathname: string): boolean {
  return DISPLAY_ALLOWED_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}