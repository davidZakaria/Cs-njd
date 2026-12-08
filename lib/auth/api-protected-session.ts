import type { Role } from "@prisma/client";

import { isDisplayRole } from "@/lib/auth/display-session";
import { isTwoFactorRequired } from "@/lib/auth/two-factor-policy";

const DISPLAY_BLOCKED_AUTH_API_PREFIXES = [
  "/api/auth/setup-2fa",
  "/api/auth/confirm-setup-2fa",
  "/api/auth/reset-2fa-setup",
] as const;

export function isMaintenanceApiPath(pathname: string): boolean {
  return (
    pathname === "/api/system/maintenance" ||
    pathname.startsWith("/api/system/maintenance/")
  );
}

export function isAuthApiPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

export function displayRoleBlockedAuthApiPath(pathname: string): boolean {
  return DISPLAY_BLOCKED_AUTH_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export type ApiGateUser = {
  role: Role;
  twoFactorVerified?: boolean;
  requiresPasswordChange?: boolean;
};

/** True when the session may call non-auth protected APIs (2FA-complete, active password). */
export function protectedApiSessionIsComplete(user: ApiGateUser): boolean {
  if (user.requiresPasswordChange) {
    return false;
  }
  if (isTwoFactorRequired(user.role) && !user.twoFactorVerified) {
    return false;
  }
  return true;
}

export function displayRoleMayCallAuthApi(
  role: Role,
  pathname: string
): boolean {
  if (!isDisplayRole(role)) {
    return true;
  }
  return !displayRoleBlockedAuthApiPath(pathname);
}