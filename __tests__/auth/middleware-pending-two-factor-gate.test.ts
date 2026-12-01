import { describe, it, expect } from "vitest";

import { getAuthGatePath } from "@/lib/auth/auth-gate";
import {
  isInPendingTwoFactorState,
  isTwoFactorPendingExpired,
  pendingTwoFactorLogoutPath,
} from "@/lib/auth/pending-two-factor";
describe("middleware pending two-factor gate expectations", () => {
  const pendingUser = {
    role: "CS_AGENT" as const,
    requiresPasswordChange: false,
    needs2FASetup: false,
    twoFactorVerified: false,
    twoFactorPendingSince: 1_700_000_000,
  };

  it("still sends pending users to verify-2fa instead of the dashboard", () => {
    expect(getAuthGatePath(pendingUser)).toBe("/verify-2fa");
    expect(isInPendingTwoFactorState(pendingUser)).toBe(true);
  });

  it("sends expired pending sessions to the logout reset flow", () => {
    const expiredSince = 1_700_000_000 - 60 * 11;
    expect(
      isTwoFactorPendingExpired(expiredSince, 1_700_000_000)
    ).toBe(true);
    expect(pendingTwoFactorLogoutPath("en")).toBe(
      "/en/logout?reason=two_factor_pending_expired"
    );
  });
});