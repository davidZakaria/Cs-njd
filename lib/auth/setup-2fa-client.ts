import type { Role } from "@prisma/client";

import { getPostAuthRedirect, resolveLocale } from "@/lib/auth-redirect";

/** Errors that should refresh the QR on the setup page. */
export const SETUP_QR_RESET_ERRORS = new Set([
  "SETUP_SECRET_CHANGED",
  "SETUP_EXPIRED",
]);

/** Setup is not available because 2FA is already active (or awaiting reset approval). */
export const SETUP_ALREADY_ENROLLED_ERRORS = new Set([
  "SETUP_NOT_ALLOWED",
  "APPROVAL_REQUIRED",
  "SETUP_ALREADY_ENABLED",
]);

export const KNOWN_SETUP_ERROR_CODES = [
  "SESSION_EXPIRED",
  "USER_NOT_FOUND",
  "QR_GENERATION_FAILED",
  "SETUP_EXPIRED",
  "SETUP_SECRET_CHANGED",
  "SETUP_ALREADY_ENABLED",
  "SETUP_NOT_ALLOWED",
  "APPROVAL_REQUIRED",
  "INVALID_CODE",
  "Unauthorized",
] as const;

export type KnownSetupErrorCode = (typeof KNOWN_SETUP_ERROR_CODES)[number];

export function isKnownSetupErrorCode(
  code: string
): code is KnownSetupErrorCode {
  return (KNOWN_SETUP_ERROR_CODES as readonly string[]).includes(code);
}

export function shouldRedirectWhenSetupBlocked(
  error: string | undefined
): boolean {
  return Boolean(error && SETUP_ALREADY_ENROLLED_ERRORS.has(error));
}

export function postAuthPathAfterBlockedSetup(
  locale: string,
  user: {
    role: Role;
    requiresPasswordChange?: boolean;
    twoFactorVerified?: boolean;
  }
): string {
  return getPostAuthRedirect(resolveLocale(locale), {
    role: user.role,
    requiresPasswordChange: user.requiresPasswordChange ?? false,
    needs2FASetup: false,
    twoFactorVerified: user.twoFactorVerified ?? false,
  });
}