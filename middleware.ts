import createMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";
import { NextResponse } from "next/server";
import { middlewareAuth } from "@/lib/auth.middleware";
import {
  canAccessRoute,
  getHomeRoute,
  isAuthRoute,
  isLoginRoute,
  isLogoutRoute,
  isMaintenanceRoute,
  isPasswordChangeRoute,
  isPublicRoute,
  isTwoFactorFlowRoute,
} from "@/lib/rbac";
import { getAuthGateRedirect } from "@/lib/auth/auth-gate";
import {
  isInPendingTwoFactorState,
  isTwoFactorPendingExpired,
  loginAllowsIncompleteSession,
  PENDING_TWO_FACTOR_EXPIRED_REASON,
} from "@/lib/auth/pending-two-factor";
import {
  maintenanceCookieOptions,
  parseMaintenanceCookie,
} from "@/lib/system/maintenance-cookie";
import { resolveMaintenanceActive } from "@/lib/system/maintenance-request";
import {
  apiAccessDeniedResponse,
  apiUnauthorizedResponse,
  isAuthApiPath,
  isPublicApiPath,
  roleMayAccessApi,
} from "@/lib/auth/api-access";
import {
  displayRoleMayCallAuthApi,
  protectedApiSessionIsComplete,
} from "@/lib/auth/api-protected-session";
import { SESSION_REVOKED_ERROR } from "@/lib/auth/session-constants";
import { isTwoFactorRequired } from "@/lib/auth/two-factor-policy";
import { isTvRoute } from "@/lib/rbac";

const intlMiddleware = createMiddleware(routing);

function attachMaintenanceCookie(
  response: NextResponse,
  enabled: boolean
): NextResponse {
  response.cookies.set(maintenanceCookieOptions(enabled));
  return response;
}

export default middlewareAuth(async (req) => {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api")) {
    if (isPublicApiPath(pathname)) {
      return NextResponse.next();
    }
    if (isAuthApiPath(pathname)) {
      if (
        req.auth?.user &&
        !displayRoleMayCallAuthApi(req.auth.user.role, pathname)
      ) {
        return apiAccessDeniedResponse();
      }
      return NextResponse.next();
    }
    if (!req.auth?.user || req.auth.error === SESSION_REVOKED_ERROR) {
      return apiUnauthorizedResponse();
    }
    if (!protectedApiSessionIsComplete(req.auth.user)) {
      return apiUnauthorizedResponse();
    }
    if (!roleMayAccessApi(req.auth.user.role, pathname)) {
      return apiAccessDeniedResponse();
    }
    return NextResponse.next();
  }

  const segments = pathname.split("/").filter(Boolean);
  const hasLocalePrefix = routing.locales.includes(segments[0] as "en" | "ar");

  if (segments[0] && !hasLocalePrefix) {
    const rest = segments.join("/");
    const target =
      rest === "login" || rest.startsWith("login/")
        ? `/${routing.defaultLocale}/login`
        : `/${routing.defaultLocale}/login`;
    return NextResponse.redirect(new URL(target, req.url));
  }

  const locale = hasLocalePrefix
    ? segments[0]
    : routing.defaultLocale;
  const pathWithoutLocale = "/" + segments.slice(hasLocalePrefix ? 1 : 0).join("/");
  const normalizedPath = pathWithoutLocale === "/" ? "/" : pathWithoutLocale.replace(/\/$/, "") || "/";

  if (isLogoutRoute(normalizedPath)) {
    return intlMiddleware(req);
  }

  if (isLoginRoute(normalizedPath)) {
    if (
      loginAllowsIncompleteSession(req.nextUrl.searchParams) ||
      req.auth?.error === "SessionRevoked"
    ) {
      return intlMiddleware(req);
    }

    if (req.auth?.user) {
      return NextResponse.redirect(
        new URL(getAuthGateRedirect(String(locale), req.auth.user), req.url)
      );
    }
    return intlMiddleware(req);
  }

  if (isPublicRoute(normalizedPath)) {
    return intlMiddleware(req);
  }

  if (!req.auth?.user || req.auth.error === SESSION_REVOKED_ERROR) {
    if (isLoginRoute(normalizedPath) || isTwoFactorFlowRoute(normalizedPath)) {
      return intlMiddleware(req);
    }
    return NextResponse.redirect(
      new URL(`/${locale}/login?reason=session_expired`, req.url)
    );
  }

  const user = req.auth.user;

  if (
    isInPendingTwoFactorState(user) &&
    isTwoFactorPendingExpired(user.twoFactorPendingSince)
  ) {
    return NextResponse.redirect(
      new URL(
        `/${locale}/logout?reason=${PENDING_TWO_FACTOR_EXPIRED_REASON}`,
        req.url
      )
    );
  }

  if (user.requiresPasswordChange) {
    if (!isPasswordChangeRoute(normalizedPath)) {
      return NextResponse.redirect(
        new URL(`/${locale}/force-password-change`, req.url)
      );
    }
    return intlMiddleware(req);
  }

  if (isPasswordChangeRoute(normalizedPath)) {
    const home = getHomeRoute(user.role);
    return NextResponse.redirect(new URL(`/${locale}${home}`, req.url));
  }

  if (
    isTwoFactorRequired(user.role) &&
    normalizedPath.startsWith("/setup-2fa") &&
    !user.needs2FASetup
  ) {
    const target = user.twoFactorVerified
      ? getHomeRoute(user.role)
      : "/verify-2fa";
    return NextResponse.redirect(new URL(`/${locale}${target}`, req.url));
  }

  if (
    isTwoFactorRequired(user.role) &&
    !user.twoFactorVerified &&
    !normalizedPath.startsWith("/setup-2fa") &&
    !normalizedPath.startsWith("/verify-2fa")
  ) {
    if (user.needs2FASetup) {
      return NextResponse.redirect(new URL(`/${locale}/setup-2fa`, req.url));
    }
    return NextResponse.redirect(new URL(`/${locale}/verify-2fa`, req.url));
  }

  if (user.twoFactorVerified && isAuthRoute(normalizedPath)) {
    if (normalizedPath.startsWith("/setup-2fa") && user.needs2FASetup) {
      return intlMiddleware(req);
    }
    const home = getHomeRoute(user.role);
    return NextResponse.redirect(new URL(`/${locale}${home}`, req.url));
  }

  const cookieMaintenance = parseMaintenanceCookie(
    req.cookies.get("njd_maintenance_mode")?.value
  );
  const maintenanceActive = await resolveMaintenanceActive(req);
  const shouldSyncCookie = cookieMaintenance !== maintenanceActive;

  if (maintenanceActive && user.role !== "SUPER_ADMIN") {
    if (user.role === "DISPLAY" && isTvRoute(normalizedPath)) {
      return intlMiddleware(req);
    }
    if (!isMaintenanceRoute(normalizedPath)) {
      const redirect = NextResponse.redirect(
        new URL(`/${locale}/maintenance`, req.url)
      );
      return shouldSyncCookie
        ? attachMaintenanceCookie(redirect, maintenanceActive)
        : redirect;
    }

    const response = intlMiddleware(req);
    return shouldSyncCookie
      ? attachMaintenanceCookie(response, maintenanceActive)
      : response;
  }

  if (!maintenanceActive && isMaintenanceRoute(normalizedPath)) {
    const home = getHomeRoute(user.role);
    const redirect = NextResponse.redirect(
      new URL(`/${locale}${home}`, req.url)
    );
    return shouldSyncCookie
      ? attachMaintenanceCookie(redirect, maintenanceActive)
      : redirect;
  }

  // Auth flow pages (login, setup/verify 2FA) are outside RBAC route lists.
  if (isAuthRoute(normalizedPath)) {
    return intlMiddleware(req);
  }

  if (!canAccessRoute(user.role, normalizedPath)) {
    const home = getHomeRoute(user.role);
    const redirect = NextResponse.redirect(new URL(`/${locale}${home}`, req.url));
    return shouldSyncCookie
      ? attachMaintenanceCookie(redirect, maintenanceActive)
      : redirect;
  }

  const response = intlMiddleware(req);
  return shouldSyncCookie
    ? attachMaintenanceCookie(response, maintenanceActive)
    : response;
});

export const config = {
  matcher: ["/((?!_next|_vercel|.*\\..*).*)"],
};
