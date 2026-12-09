import type { JWT } from "@auth/core/jwt";

import { prisma } from "@/lib/prisma";
import { isInfrastructureError } from "@/lib/prisma/infrastructure-error";

import { SESSION_REVOKED_ERROR } from "@/lib/auth/session-constants";
import { userNeedsTwoFactorEnrollment } from "@/lib/auth/two-factor-enrollment";
import { isTwoFactorVerifiedForUser } from "@/lib/auth/two-factor-verified";
import {
  isTwoFactorRequired,
  passwordOnlySessionFlags,
} from "@/lib/auth/two-factor-policy";

export { SESSION_REVOKED_ERROR };

export async function applySessionVersionToToken(token: JWT): Promise<JWT> {
  if (!token.id) return token;

  try {
    return await syncSessionVersionFromDatabase(token);
  } catch (error) {
    if (isInfrastructureError(error)) {
      return token;
    }
    throw error;
  }
}

async function syncSessionVersionFromDatabase(token: JWT): Promise<JWT> {
  const dbUser = await prisma.user.findUnique({
    where: { id: String(token.id) },
    select: {
      sessionVersion: true,
      deletedAt: true,
      isActive: true,
      role: true,
      is2FAEnabled: true,
      requiresPasswordChange: true,
      twoFactorSecret: true,
    },
  });

  // Deactivation also bumps sessionVersion; checking isActive here too means a disabled
  // account loses access on its next request even if that bump was ever missed.
  if (!dbUser || dbUser.deletedAt || dbUser.isActive === false) {
    return { ...token, error: SESSION_REVOKED_ERROR };
  }

  const needs2FASetup = isTwoFactorRequired(dbUser.role)
    ? userNeedsTwoFactorEnrollment(dbUser)
    : false;

  const kioskFlags = passwordOnlySessionFlags(dbUser.role);

  const tokenVersion =
    typeof token.sessionVersion === "number" ? token.sessionVersion : null;

  let twoFactorVerified = false;
  if (kioskFlags) {
    twoFactorVerified = true;
  } else if (!needs2FASetup && isTwoFactorRequired(dbUser.role)) {
    twoFactorVerified = await isTwoFactorVerifiedForUser(String(token.id));
  }

  let twoFactorPendingSince: number | undefined = token.twoFactorPendingSince as
    | number
    | undefined;

  const pendingEnrollment =
    isTwoFactorRequired(dbUser.role) &&
    !dbUser.requiresPasswordChange &&
    needs2FASetup;
  const pendingVerify =
    isTwoFactorRequired(dbUser.role) &&
    !dbUser.requiresPasswordChange &&
    !needs2FASetup &&
    !twoFactorVerified;

  if (pendingEnrollment || pendingVerify) {
    if (twoFactorPendingSince == null) {
      const lastPasswordOk = await prisma.loginHistory.findFirst({
        where: { userId: String(token.id), status: "PASSWORD_OK" },
        orderBy: { timestamp: "desc" },
        select: { timestamp: true },
      });
      twoFactorPendingSince = lastPasswordOk
        ? Math.floor(lastPasswordOk.timestamp.getTime() / 1000)
        : Math.floor(Date.now() / 1000);
    }
  } else {
    twoFactorPendingSince = undefined;
  }

  // The middleware only sees the cookie. When the role in the cookie is older than the
  // database, flag it so the dashboard can re-issue the cookie (GET /api/auth/session runs
  // this same callback and writes a fresh one) without signing the user out.
  const cookieRole = typeof token.role === "string" ? token.role : null;
  const cookieStale = cookieRole !== null && cookieRole !== dbUser.role;

  const synced = {
    sessionVersion: dbUser.sessionVersion,
    role: dbUser.role,
    is2FAEnabled: kioskFlags?.is2FAEnabled ?? dbUser.is2FAEnabled,
    requiresPasswordChange: dbUser.requiresPasswordChange,
    needs2FASetup: kioskFlags?.needs2FASetup ?? needs2FASetup,
    twoFactorVerified,
    twoFactorPendingSince,
    cookieStale,
    error: undefined as string | undefined,
  };

  if (tokenVersion == null) {
    return {
      ...token,
      ...synced,
    };
  }

  if (tokenVersion !== dbUser.sessionVersion) {
    return { ...token, error: SESSION_REVOKED_ERROR };
  }

  return {
    ...token,
    ...synced,
  };
}
