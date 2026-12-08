import type { Role } from "@prisma/client";
import type { JWT } from "@auth/core/jwt";

/** Default: 30 days — long-lived session for kiosk DISPLAY accounts only. */
export const DISPLAY_SESSION_MAX_AGE_SECONDS = Number(
  process.env.AUTH_DISPLAY_SESSION_MAX_AGE_SECONDS ?? 30 * 24 * 60 * 60
);

export function isDisplayRole(role: Role): boolean {
  return role === "DISPLAY";
}

/** When true, the TV leaderboard may include CS agent first names (off by default). */
export function tvAgentLeaderboardEnabled(): boolean {
  return process.env.TV_SHOW_AGENT_LEADERBOARD === "true";
}

export function applyDisplaySessionExpiry(token: JWT): JWT {
  if (token.role !== "DISPLAY") return token;
  return {
    ...token,
    exp: Math.floor(Date.now() / 1000) + DISPLAY_SESSION_MAX_AGE_SECONDS,
  };
}

/** Cookie options for refreshed DISPLAY kiosk sessions (matches JWT lifetime). */
export function displaySessionCookieAttributes(): {
  maxAge: number;
  httpOnly: true;
  sameSite: "lax";
  path: string;
  secure: boolean;
} {
  return {
    maxAge: DISPLAY_SESSION_MAX_AGE_SECONDS,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  };
}