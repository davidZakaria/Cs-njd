import type { Role } from "@prisma/client";
import type { Session } from "next-auth";
import type { JWT } from "@auth/core/jwt";

import { computeTwoFactorPendingSince } from "@/lib/auth/pending-two-factor";
import { SESSION_REVOKED_ERROR } from "@/lib/auth/session-constants";

type JwtUser = {
  id?: string;
  role: Role;
  is2FAEnabled: boolean;
  needs2FASetup: boolean;
  twoFactorVerified: boolean;
  requiresPasswordChange: boolean;
  sessionVersion: number;
};

export function applyJwtUserFields(token: JWT, user: JwtUser): JWT {
  const twoFactorPendingSince = computeTwoFactorPendingSince(user);

  return {
    ...token,
    id: user.id!,
    role: user.role,
    is2FAEnabled: user.is2FAEnabled,
    needs2FASetup: user.needs2FASetup,
    twoFactorVerified: user.twoFactorVerified,
    requiresPasswordChange: user.requiresPasswordChange,
    sessionVersion: user.sessionVersion,
    twoFactorPendingSince,
    error: undefined,
  };
}

/** Client session updates must not override 2FA gate flags — those are DB-derived on the server. */
export function applyJwtClientUpdate(
  token: JWT,
  session: Record<string, unknown> | undefined
): JWT {
  if (!session) return token;

  return {
    ...token,
    requiresPasswordChange:
      (session.requiresPasswordChange as boolean | undefined) ??
      token.requiresPasswordChange,
  };
}

export function buildSessionFromToken(
  session: Session,
  token: JWT
): Session {
  if (token.error === SESSION_REVOKED_ERROR) {
    return {
      ...session,
      user: undefined,
      error: SESSION_REVOKED_ERROR,
    } as unknown as Session;
  }

  if (!token.id) {
    return session;
  }

  session.user.id = token.id as string;
  session.user.role = token.role as Role;
  session.user.is2FAEnabled = token.is2FAEnabled as boolean;
  session.user.needs2FASetup = token.needs2FASetup as boolean;
  session.user.twoFactorVerified = token.twoFactorVerified as boolean;
  session.user.requiresPasswordChange =
    token.requiresPasswordChange as boolean;
  session.user.sessionVersion = token.sessionVersion as number;
  session.user.twoFactorPendingSince = token.twoFactorPendingSince as
    | number
    | undefined;
  if (token.cookieStale === true) session.cookieStale = true;
  else delete session.cookieStale;
  return session;
}
