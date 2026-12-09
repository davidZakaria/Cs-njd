import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";

import { CredentialsSignin } from "@auth/core/errors";

import { authConfig } from "@/lib/auth.config";
import { ACCOUNT_DISABLED_ERROR } from "@/lib/auth/error-codes";
import { recordLoginAttempt } from "@/lib/auth/login-history";
import {
  applyJwtClientUpdate,
  applyJwtUserFields,
  buildSessionFromToken,
} from "@/lib/auth/jwt-session-callbacks";
import {
  getIpFromRequest,
  getUserAgentFromRequest,
} from "@/lib/auth/request-meta";
import {
  applySessionVersionToToken,
} from "@/lib/auth/session-version";
import { userNeedsTwoFactorEnrollment } from "@/lib/auth/two-factor-enrollment";
import { applyDisplaySessionExpiry } from "@/lib/auth/display-session";
import {
  isTwoFactorRequired,
  passwordOnlySessionFlags,
} from "@/lib/auth/two-factor-policy";
import { prisma } from "@/lib/prisma";
import {
  assertCredentialLoginRateLimitsAllowed,
  clearCredentialLoginRateLimitFailures,
  credentialLoginRateLimitKeys,
  recordCredentialLoginRateLimitFailures,
} from "@/lib/auth/credential-login-rate-limit";
import { AUTH_RATE_LIMIT_ERROR } from "@/lib/security/rate-limit";

class AuthRateLimitedError extends CredentialsSignin {
  code = AUTH_RATE_LIMIT_ERROR;
}

class AccountDisabledError extends CredentialsSignin {
  code = ACCOUNT_DISABLED_ERROR;
}

declare module "next-auth" {
  interface User {
    role: Role;
    is2FAEnabled: boolean;
    needs2FASetup: boolean;
    twoFactorVerified: boolean;
    requiresPasswordChange: boolean;
    sessionVersion: number;
    twoFactorPendingSince?: number;
  }

  interface Session {
    user: User & {
      id: string;
      email: string;
      name: string;
    };
    error?: string;
    /** The session cookie still carries an older role than the database (see session-version.ts). */
    cookieStale?: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: Role;
    is2FAEnabled: boolean;
    needs2FASetup: boolean;
    twoFactorVerified: boolean;
    requiresPasswordChange: boolean;
    sessionVersion?: number;
    twoFactorPendingSince?: number;
    /** Request-time only: the incoming cookie's role differs from the database. */
    cookieStale?: boolean;
    error?: string;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const email = String(credentials?.email ?? "").toLowerCase().trim();
        const password = String(credentials?.password ?? "");
        const ipAddress = getIpFromRequest(request);
        const userAgent = getUserAgentFromRequest(request);
        const rateLimitKeys = credentialLoginRateLimitKeys(ipAddress, email);

        if (!assertCredentialLoginRateLimitsAllowed(rateLimitKeys).allowed) {
          throw new AuthRateLimitedError();
        }

        if (!email || !password) {
          recordCredentialLoginRateLimitFailures(rateLimitKeys);
          await recordLoginAttempt({
            email: email || "unknown",
            status: "FAILED",
            ipAddress,
            userAgent,
          });
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user || user.deletedAt) {
          recordCredentialLoginRateLimitFailures(rateLimitKeys);
          await recordLoginAttempt({
            email,
            status: "FAILED",
            ipAddress,
            userAgent,
          });
          return null;
        }

        const valid = await bcrypt.compare(password, user.password);
        if (!valid) {
          recordCredentialLoginRateLimitFailures(rateLimitKeys);
          await recordLoginAttempt({
            email,
            status: "FAILED",
            userId: user.id,
            ipAddress,
            userAgent,
          });
          return null;
        }

        if (!user.isActive) {
          recordCredentialLoginRateLimitFailures(rateLimitKeys);
          await recordLoginAttempt({
            email,
            status: "FAILED",
            userId: user.id,
            ipAddress,
            userAgent,
          });
          throw new AccountDisabledError();
        }

        clearCredentialLoginRateLimitFailures(rateLimitKeys, ipAddress);

        const kioskFlags = passwordOnlySessionFlags(user.role);
        const passwordOnlyLogin =
          kioskFlags !== null || !isTwoFactorRequired(user.role);

        if (passwordOnlyLogin) {
          await prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
          });
          await recordLoginAttempt({
            email,
            status: "SUCCESS",
            userId: user.id,
            ipAddress,
            userAgent,
          });
        } else {
          await recordLoginAttempt({
            email,
            status: "PASSWORD_OK",
            userId: user.id,
            ipAddress,
            userAgent,
          });
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          is2FAEnabled: kioskFlags?.is2FAEnabled ?? user.is2FAEnabled,
          needs2FASetup:
            kioskFlags?.needs2FASetup ??
            userNeedsTwoFactorEnrollment(user),
          twoFactorVerified: kioskFlags?.twoFactorVerified ?? false,
          requiresPasswordChange: user.requiresPasswordChange,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token = applyJwtUserFields(token, user);
      } else if (trigger === "update") {
        token = applyJwtClientUpdate(
          token,
          session as Record<string, unknown> | undefined
        );
      }

      return applyDisplaySessionExpiry(await applySessionVersionToToken(token));
    },
    async session({ session, token }) {
      return buildSessionFromToken(session, token);
    },
  },
});
