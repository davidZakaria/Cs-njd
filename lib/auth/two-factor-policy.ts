import type { Role } from "@prisma/client";

import { isDisplayRole } from "@/lib/auth/display-session";

/** Site engineers and TV kiosk accounts use password-only login. */
export function isTwoFactorRequired(role: Role): boolean {
  return role !== "ENGINEER" && !isDisplayRole(role);
}

export function engineerSessionFlags(role: Role) {
  if (role !== "ENGINEER") {
    return null;
  }
  return {
    is2FAEnabled: false,
    needs2FASetup: false,
    twoFactorVerified: true,
  };
}

export function displaySessionFlags(role: Role) {
  if (!isDisplayRole(role)) {
    return null;
  }
  return {
    is2FAEnabled: false,
    needs2FASetup: false,
    twoFactorVerified: true,
  };
}

export function passwordOnlySessionFlags(role: Role) {
  return engineerSessionFlags(role) ?? displaySessionFlags(role);
}
