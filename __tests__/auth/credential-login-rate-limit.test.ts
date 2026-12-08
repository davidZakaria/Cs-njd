import { describe, expect, it, beforeEach, vi } from "vitest";

import {
  assertCredentialLoginRateLimitsAllowed,
  clearCredentialLoginRateLimitFailures,
  credentialLoginRateLimitKeys,
  recordCredentialLoginRateLimitFailures,
} from "@/lib/auth/credential-login-rate-limit";
import { clearFailures, recordFailure } from "@/lib/security/rate-limit";

describe("credential login rate limit (incl. DISPLAY kiosk)", () => {
  const ip = "10.0.0.50";
  const displayEmail = "tv-display@njd.local";

  beforeEach(() => {
    vi.useFakeTimers();
    for (const key of credentialLoginRateLimitKeys(ip, displayEmail)) {
      clearFailures(key);
    }
    clearFailures("2fa:10.0.0.50");
  });

  it("tracks both IP and email keys for DISPLAY-style accounts", () => {
    expect(credentialLoginRateLimitKeys(ip, displayEmail)).toEqual([
      "login:10.0.0.50",
      "login:email:tv-display@njd.local",
    ]);
  });

  it("locks out after repeated failures on the email key even if IP key is fresh", () => {
    const keys = credentialLoginRateLimitKeys(ip, displayEmail);
    const emailKey = keys[1]!;

    for (let i = 0; i < 5; i++) {
      recordFailure(emailKey);
    }

    expect(assertCredentialLoginRateLimitsAllowed(keys).allowed).toBe(false);
  });

  it("clears IP and email counters on successful login path", () => {
    const keys = credentialLoginRateLimitKeys(ip, displayEmail);
    recordCredentialLoginRateLimitFailures(keys);
    recordCredentialLoginRateLimitFailures(keys);
    recordCredentialLoginRateLimitFailures(keys);

    clearCredentialLoginRateLimitFailures(keys, ip);
    expect(assertCredentialLoginRateLimitsAllowed(keys).allowed).toBe(true);
  });
});