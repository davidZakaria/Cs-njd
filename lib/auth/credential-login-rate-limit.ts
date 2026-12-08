import {
  authRateLimitKey,
  checkRateLimit,
  clearFailures,
  recordFailure,
} from "@/lib/security/rate-limit";

/** IP + email keys — stops brute force on kiosk DISPLAY accounts from rotating IPs. */
export function credentialLoginRateLimitKeys(
  ipAddress: string | undefined,
  email: string
): string[] {
  const keys = [authRateLimitKey("login", ipAddress)];
  const normalized = email.trim().toLowerCase();
  if (normalized) {
    keys.push(`login:email:${normalized}`);
  }
  return keys;
}

export function assertCredentialLoginRateLimitsAllowed(keys: string[]): {
  allowed: boolean;
} {
  for (const key of keys) {
    const result = checkRateLimit(key);
    if (!result.allowed) {
      return { allowed: false };
    }
  }
  return { allowed: true };
}

export function recordCredentialLoginRateLimitFailures(keys: string[]): void {
  for (const key of keys) {
    recordFailure(key);
  }
}

export function clearCredentialLoginRateLimitFailures(
  keys: string[],
  ipAddress: string | undefined
): void {
  for (const key of keys) {
    clearFailures(key);
  }
  clearFailures(authRateLimitKey("2fa", ipAddress));
}