import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JWT } from "@auth/core/jwt";

const mockPrismaUser = { findUnique: vi.fn() };
const mockLoginHistory = { findFirst: vi.fn() };

vi.mock("@/lib/prisma", () => ({
  prisma: { user: mockPrismaUser, loginHistory: mockLoginHistory },
}));
vi.mock("@/lib/auth/two-factor-verified", () => ({
  isTwoFactorVerifiedForUser: vi.fn(async () => true),
}));

const baseToken: JWT = {
  id: "user-1",
  role: "CS_AGENT",
  is2FAEnabled: true,
  needs2FASetup: false,
  twoFactorVerified: true,
  requiresPasswordChange: false,
  sessionVersion: 3,
};

const dbUser = {
  id: "user-1",
  sessionVersion: 3,
  deletedAt: null,
  isActive: true,
  role: "CS_AGENT",
  is2FAEnabled: true,
  requiresPasswordChange: false,
  twoFactorSecret: "fake-secret",
};

describe("session refresh without signing out", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("revokes a deactivated account on its next request", async () => {
    const { applySessionVersionToToken, SESSION_REVOKED_ERROR } = await import(
      "@/lib/auth/session-version"
    );
    mockPrismaUser.findUnique.mockResolvedValue({ ...dbUser, isActive: false });
    const result = await applySessionVersionToToken({ ...baseToken });
    expect(result.error).toBe(SESSION_REVOKED_ERROR);
  });

  it("reads isActive in the same single query (no extra database cost)", async () => {
    const { applySessionVersionToToken } = await import("@/lib/auth/session-version");
    mockPrismaUser.findUnique.mockResolvedValue(dbUser);
    await applySessionVersionToToken({ ...baseToken });
    expect(mockPrismaUser.findUnique).toHaveBeenCalledTimes(1);
    expect(mockPrismaUser.findUnique.mock.calls[0][0].select).toMatchObject({
      isActive: true,
      role: true,
      sessionVersion: true,
    });
  });

  it("applies a new role at once and flags the cookie as stale", async () => {
    const { applySessionVersionToToken } = await import("@/lib/auth/session-version");
    mockPrismaUser.findUnique.mockResolvedValue({ ...dbUser, role: "MANAGEMENT" });
    const result = await applySessionVersionToToken({ ...baseToken });
    expect(result.role).toBe("MANAGEMENT");
    expect(result.cookieStale).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it("does not flag a cookie whose role matches", async () => {
    const { applySessionVersionToToken } = await import("@/lib/auth/session-version");
    mockPrismaUser.findUnique.mockResolvedValue(dbUser);
    const result = await applySessionVersionToToken({ ...baseToken });
    expect(result.cookieStale).toBe(false);
  });

  it("exposes cookieStale on the session only while it is true", async () => {
    const { buildSessionFromToken } = await import("@/lib/auth/jwt-session-callbacks");
    const make = () =>
      ({ user: { id: "", email: "fake@example.test", name: "Fake" }, expires: "" }) as never;
    const stale = buildSessionFromToken(make(), { ...baseToken, cookieStale: true });
    expect(stale.cookieStale).toBe(true);
    const fresh = buildSessionFromToken(make(), { ...baseToken, cookieStale: false });
    expect("cookieStale" in fresh).toBe(false);
  });

  it("never writes cookieStale into the cookie", async () => {
    const { encodeAuthSessionJwt } = await import("@/lib/auth/jwt-encode");
    const { decode } = await import("@auth/core/jwt");
    const secret = "fake-local-secret-fake-local-secret-0123";
    const salt = "authjs.session-token";
    const encoded = await encodeAuthSessionJwt({
      token: { ...baseToken, role: "MANAGEMENT", cookieStale: true },
      secret,
      salt,
    });
    const decoded = await decode({ token: encoded, secret, salt });
    expect(decoded?.role).toBe("MANAGEMENT");
    expect(decoded && "cookieStale" in decoded).toBe(false);
  });
});

describe("session-sync client helpers", () => {
  it("parses the live stream session event", async () => {
    const { parseSessionSyncMessage } = await import("@/lib/auth/session-sync-client");
    expect(parseSessionSyncMessage('{"revoked":true}')).toBe("revoked");
    expect(parseSessionSyncMessage('{"refresh":true}')).toBe("refresh");
    expect(parseSessionSyncMessage("{}")).toBeNull();
    expect(parseSessionSyncMessage("nope")).toBeNull();
  });

  it("refreshes the cookie at most once per 30s", async () => {
    const { shouldRefreshSessionCookie, SESSION_REFRESH_MIN_GAP_MS } = await import(
      "@/lib/auth/session-sync-client"
    );
    expect(shouldRefreshSessionCookie(null, 1)).toBe(true);
    expect(shouldRefreshSessionCookie(1_000, 1_000 + SESSION_REFRESH_MIN_GAP_MS - 1)).toBe(false);
    expect(shouldRefreshSessionCookie(1_000, 1_000 + SESSION_REFRESH_MIN_GAP_MS)).toBe(true);
  });
});
