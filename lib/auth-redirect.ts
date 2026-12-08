import type { Role } from "@prisma/client";
import { routing, type Locale } from "@/i18n/routing";
import { resolveSafeCallbackPath } from "@/lib/auth/safe-callback-url";
import { getHomeRoute, isPasswordChangeRoute } from "@/lib/rbac";
import {
  getAuthGatePath,
  type AuthGateUser,
} from "@/lib/auth/auth-gate";

export { isPasswordChangeRoute };

type PostAuthUser = AuthGateUser & {
  role: Role;
};

export function resolveLocale(locale: string | undefined): Locale {
  if (locale && routing.locales.includes(locale as Locale)) {
    return locale as Locale;
  }
  return routing.defaultLocale;
}

/** Locale-agnostic app path after auth gates (for next-intl router). */
export function getPostAuthPath(user: PostAuthUser): string {
  return getAuthGatePath(user);
}

/** Ordered gate: password change → 2FA setup → 2FA verify → home. */
export function getPostAuthRedirect(locale: string, user: PostAuthUser): string {
  const safeLocale = resolveLocale(locale);
  return `/${safeLocale}${getPostAuthPath(user)}`;
}

function withCallbackQuery(
  pathWithLocale: string,
  callbackRaw: string | null | undefined,
  origin: string
): string {
  const callback = resolveSafeCallbackPath(callbackRaw, origin);
  if (!callback) return pathWithLocale;
  const joiner = pathWithLocale.includes("?") ? "&" : "?";
  return `${pathWithLocale}${joiner}callbackUrl=${encodeURIComponent(callback)}`;
}

/** Honors a same-origin callback path after auth gates; otherwise default home/gate redirect. */
export function resolveLoginSuccessRedirect(
  locale: string,
  user: PostAuthUser,
  callbackRaw: string | null | undefined,
  origin: string
): string {
  const safeLocale = resolveLocale(locale);
  const gatePath = getPostAuthPath(user);
  if (gatePath !== getHomeRoute(user.role)) {
    return withCallbackQuery(`/${safeLocale}${gatePath}`, callbackRaw, origin);
  }
  const callback = resolveSafeCallbackPath(callbackRaw, origin);
  if (callback) {
    return callback;
  }
  return getPostAuthRedirect(locale, user);
}

/** After 2FA verify/setup, honor callback when auth gates are complete. */
export function resolvePostTwoFactorRedirect(
  locale: string,
  user: PostAuthUser,
  callbackRaw: string | null | undefined,
  origin: string
): string {
  return resolveLoginSuccessRedirect(locale, user, callbackRaw, origin);
}
