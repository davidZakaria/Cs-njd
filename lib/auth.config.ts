import type { NextAuthConfig } from "next-auth";

import {
  applyJwtClientUpdate,
  applyJwtUserFields,
  buildSessionFromToken,
} from "@/lib/auth/jwt-session-callbacks";
import { encodeAuthSessionJwt } from "@/lib/auth/jwt-encode";
import {
  SESSION_REVOKED_ERROR,
  SESSION_MAX_AGE_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
  buildSessionCookieOptions,
} from "@/lib/auth/session-constants";

export { SESSION_REVOKED_ERROR };

export const authConfig = {
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },
  cookies: {
    sessionToken: {
      options: buildSessionCookieOptions(),
    },
  },
  pages: {
    signIn: "/en/login",
  },
  providers: [],
  jwt: {
    encode: encodeAuthSessionJwt,
  },
  callbacks: {
    authorized({ auth, request }) {
      const pathname = request.nextUrl.pathname;
      const isLogin = pathname.includes("/login");
      const isLogout = pathname.includes("/logout");
      const is2fa =
        pathname.includes("/setup-2fa") ||
        pathname.includes("/verify-2fa") ||
        pathname.includes("/force-password-change");
      if (isLogin || isLogout || is2fa) return true;
      if (auth?.error === SESSION_REVOKED_ERROR) return false;
      return !!auth?.user;
    },
    jwt({ token, user, trigger, session }) {
      if (user) {
        return applyJwtUserFields(token, user);
      }

      if (trigger === "update") {
        return applyJwtClientUpdate(
          token,
          session as Record<string, unknown> | undefined
        );
      }

      return token;
    },
    session({ session, token }) {
      return buildSessionFromToken(session, token);
    },
  },
} satisfies NextAuthConfig;
