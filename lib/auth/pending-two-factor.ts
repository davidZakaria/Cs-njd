import type { Role } from "@prisma/client";

import type { AuthGateUser } from "@/lib/auth/auth-gate";
import { isTwoFactorRequired } from "@/lib/auth/two-factor-policy";

/** Max time allowed on verify-2fa / setup-2fa after password login (default: 10 minutes). */
export const PENDING_TWO_FACTOR_MAX_AGE_SECONDS = Number(
  process.env.AUTH_PENDING_TWO_FACTOR_MAX_AGE_SECONDS ?? 10 * 60
);

export const PENDING_TWO_FACTOR_EXPIRED_REASON = "two_factor_pending_expired";

export type PendingTwoFactorUser = AuthGateUser & {
  role: Role;
  twoFactorPendingSince?: number;
};

export function isInPendingTwoFactorState(user: AuthGateUser & { role: Role }): boolean {
  if (!isTwoFactorRequired(user.role)) {
    return false;
  }
  if (user.requiresPasswordChange) {
    return false;
  }
  if (user.needs2FASetup) {
    return true;
  }
  return !user.twoFactorVerified;
}

export function isTwoFactorPendingExpired(
  twoFactorPendingSince: number | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (twoFactorPendingSince == null || !Number.isFinite(twoFactorPendingSince)) {
    return false;
  }
  return nowSeconds - twoFactorPendingSince > PENDING_TWO_FACTOR_MAX_AGE_SECONDS;
}

export function pendingTwoFactorLogoutPath(locale: string): string {
  return `/${locale}/logout?reason=${PENDING_TWO_FACTOR_EXPIRED_REASON}`;
}

export function loginReauthReasons(): Set<string> {
  return new Set([
    "session_expired",
    PENDING_TWO_FACTOR_EXPIRED_REASON,
  ]);
}

export function loginAllowsIncompleteSession(searchParams: URLSearchParams): boolean {
  if (searchParams.get("signout") === "1") {
    return true;
  }
  const reason = searchParams.get("reason");
  return reason != null && loginReauthReasons().has(reason);
}

export function computeTwoFactorPendingSince(
  user: AuthGateUser & { role: Role }
): number | undefined {
  if (!isInPendingTwoFactorState(user)) {
    return undefined;
  }
  return Math.floor(Date.now() / 1000);
}