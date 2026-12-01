import { describe, it, expect } from "vitest";

import {
  PENDING_TWO_FACTOR_MAX_AGE_SECONDS,
  computeTwoFactorPendingSince,
  isInPendingTwoFactorState,
  isTwoFactorPendingExpired,
  loginAllowsIncompleteSession,
  pendingTwoFactorLogoutPath,
} from "@/lib/auth/pending-two-factor";
import { isLogoutRoute } from "@/lib/rbac";

describe("pending two-factor helpers", () => {
  it("detects pending verify state", () => {
    expect(
      isInPendingTwoFactorState({
        role: "CS_AGENT",
        requiresPasswordChange: false,
        needs2FASetup: false,
        twoFactorVerified: false,
      })
    ).toBe(true);
  });

  it("detects pending setup state", () => {
    expect(
      isInPendingTwoFactorState({
        role: "CS_AGENT",
        needs2FASetup: true,
        twoFactorVerified: false,
      })
    ).toBe(true);
  });

  it("excludes fully verified sessions", () => {
    expect(
      isInPendingTwoFactorState({
        role: "CS_AGENT",
        needs2FASetup: false,
        twoFactorVerified: true,
      })
    ).toBe(false);
  });

  it("excludes engineer bypass", () => {
    expect(
      isInPendingTwoFactorState({
        role: "ENGINEER",
        needs2FASetup: true,
        twoFactorVerified: false,
      })
    ).toBe(false);
  });

  it("expires pending sessions after the configured window", () => {
    const now = 1_700_000_000;
    const since = now - PENDING_TWO_FACTOR_MAX_AGE_SECONDS - 1;
    expect(isTwoFactorPendingExpired(since, now)).toBe(true);
  });

  it("keeps pending sessions inside the window", () => {
    const now = 1_700_000_000;
    const since = now - PENDING_TWO_FACTOR_MAX_AGE_SECONDS + 30;
    expect(isTwoFactorPendingExpired(since, now)).toBe(false);
  });

  it("treats missing pending timestamp as not expired", () => {
    expect(isTwoFactorPendingExpired(undefined, 1_700_000_000)).toBe(false);
  });

  it("allows login when signout or reauth reason is present", () => {
    expect(loginAllowsIncompleteSession(new URLSearchParams("signout=1"))).toBe(
      true
    );
    expect(
      loginAllowsIncompleteSession(
        new URLSearchParams("reason=two_factor_pending_expired")
      )
    ).toBe(true);
    expect(
      loginAllowsIncompleteSession(new URLSearchParams("reason=session_expired"))
    ).toBe(true);
    expect(loginAllowsIncompleteSession(new URLSearchParams())).toBe(false);
  });

  it("sets pending timestamp only when the session is mid-2FA", () => {
    const pending = computeTwoFactorPendingSince({
      role: "CS_AGENT",
      needs2FASetup: false,
      twoFactorVerified: false,
    });
    expect(typeof pending).toBe("number");

    expect(
      computeTwoFactorPendingSince({
        role: "CS_AGENT",
        needs2FASetup: false,
        twoFactorVerified: true,
      })
    ).toBeUndefined();
  });

  it("builds logout paths for expired pending sessions", () => {
    expect(pendingTwoFactorLogoutPath("ar")).toBe(
      "/ar/logout?reason=two_factor_pending_expired"
    );
  });

  it("recognizes logout routes", () => {
    expect(isLogoutRoute("/logout")).toBe(true);
    expect(isLogoutRoute("/logout?x=1")).toBe(false);
    expect(isLogoutRoute("/dashboard")).toBe(false);
  });
});