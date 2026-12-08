import {
  authRateLimitKey,
  checkRateLimit,
  clearFailures,
  recordFailure,
} from "@/lib/security/rate-limit";

/**
 * IP-wide key plus IP+email composite — stops kiosk brute force without letting
 * an attacker lock out an arbitrary email from another IP.
 */
export function credentialLoginRateLimitKeys(
  ipAddress: string | undefined,
  email: string
): string[] {
  const ip = ipAddress ?? "unknown";
  const keys = [authRateLimitKey("login", ipAddress)];
  const normalized = email.trim().toLowerCase();
  if (normalized) {
    keys.push(`login:email:${ip}:${normalized}`);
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