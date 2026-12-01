import { describe, expect, it } from "vitest";

import {
  getSetupErrorMessageKey,
  isKnownSetupErrorCode,
  postAuthPathAfterBlockedSetup,
  shouldRedirectWhenSetupBlocked,
} from "@/lib/auth/setup-2fa-client";

describe("setup-2fa-client", () => {
  it("treats missing error as known but not redirect", () => {
    expect(isKnownSetupErrorCode("SETUP_NOT_ALLOWED")).toBe(true);
    expect(isKnownSetupErrorCode("APPROVAL_REQUIRED")).toBe(true);
    expect(isKnownSetupErrorCode("SETUP_ALREADY_ENABLED")).toBe(true);
    expect(shouldRedirectWhenSetupBlocked("SETUP_NOT_ALLOWED")).toBe(true);
    expect(shouldRedirectWhenSetupBlocked("APPROVAL_REQUIRED")).toBe(false);
    expect(shouldRedirectWhenSetupBlocked("SETUP_ALREADY_ENABLED")).toBe(true);
    expect(shouldRedirectWhenSetupBlocked("SETUP_EXPIRED")).toBe(false);
    expect(shouldRedirectWhenSetupBlocked("QR_GENERATION_FAILED")).toBe(false);
  });

  it("routes verified users to the dashboard after blocked setup", () => {
    expect(
      postAuthPathAfterBlockedSetup("en", {
        role: "CS_AGENT",
        twoFactorVerified: true,
      })
    ).toBe("/en/dashboard");
  });

  it("maps setup errors to message keys without leaking raw codes", () => {
    expect(getSetupErrorMessageKey("RATE_LIMITED")).toBe("setupRateLimited");
    expect(getSetupErrorMessageKey("SETUP_NOT_ALLOWED")).toBe(
      "verifyErrors.SETUP_NOT_ALLOWED"
    );
    expect(getSetupErrorMessageKey("SOME_NEW_CODE")).toBe(
      "setupUnexpectedError"
    );
    expect(getSetupErrorMessageKey(undefined)).toBe("qrLoadFailed");
  });

  it("routes unverified users to verify-2fa after blocked setup", () => {
    expect(
      postAuthPathAfterBlockedSetup("ar", {
        role: "CS_AGENT",
        twoFactorVerified: false,
      })
    ).toBe("/ar/verify-2fa");
  });
});