import { describe, expect, it } from "vitest";

import {
  displayRoleBlockedAuthApiPath,
  displayRoleMayCallAuthApi,
  protectedApiSessionIsComplete,
} from "@/lib/auth/api-protected-session";

describe("protected API session gate", () => {
  it("blocks staff with incomplete 2FA from protected APIs", () => {
    expect(
      protectedApiSessionIsComplete({
        role: "MANAGEMENT",
        twoFactorVerified: false,
        requiresPasswordChange: false,
      })
    ).toBe(false);
    expect(
      protectedApiSessionIsComplete({
        role: "MANAGEMENT",
        twoFactorVerified: true,
        requiresPasswordChange: false,
      })
    ).toBe(true);
  });

  it("allows password-only ENGINEER and DISPLAY sessions", () => {
    expect(
      protectedApiSessionIsComplete({
        role: "ENGINEER",
        twoFactorVerified: false,
        requiresPasswordChange: false,
      })
    ).toBe(true);
    expect(
      protectedApiSessionIsComplete({
        role: "DISPLAY",
        twoFactorVerified: true,
        requiresPasswordChange: false,
      })
    ).toBe(true);
  });

  it("blocks DISPLAY from 2FA setup/reset auth APIs", () => {
    expect(displayRoleBlockedAuthApiPath("/api/auth/setup-2fa")).toBe(true);
    expect(displayRoleBlockedAuthApiPath("/api/auth/reset-2fa-setup")).toBe(
      true
    );
    expect(displayRoleMayCallAuthApi("DISPLAY", "/api/auth/setup-2fa")).toBe(
      false
    );
    expect(displayRoleMayCallAuthApi("DISPLAY", "/api/auth/verify-2fa")).toBe(
      true
    );
    expect(displayRoleMayCallAuthApi("SUPER_ADMIN", "/api/auth/setup-2fa")).toBe(
      true
    );
  });
});