import { describe, expect, it } from "vitest";

import { resolveLoginSuccessRedirect } from "@/lib/auth-redirect";

describe("resolveLoginSuccessRedirect", () => {
  const origin = "https://njd-crm.test";

  it("carries callbackUrl through verify-2fa gate", () => {
    const url = resolveLoginSuccessRedirect(
      "en",
      {
        role: "CS_AGENT",
        requiresPasswordChange: false,
        needs2FASetup: false,
        twoFactorVerified: false,
      },
      "/en/executive",
      origin
    );

    expect(url).toBe("/en/verify-2fa?callbackUrl=%2Fen%2Fexecutive");
  });

  it("uses callback when two-factor is already complete", () => {
    const url = resolveLoginSuccessRedirect(
      "en",
      {
        role: "CS_AGENT",
        requiresPasswordChange: false,
        needs2FASetup: false,
        twoFactorVerified: true,
      },
      "/en/tv",
      origin
    );

    expect(url).toBe("/en/tv");
  });
});