import { describe, expect, it } from "vitest";

import { resolveSafeCallbackPath } from "@/lib/auth/safe-callback-url";

describe("resolveSafeCallbackPath", () => {
  const origin = "https://njd-crm.com";

  it("accepts same-origin relative paths", () => {
    expect(resolveSafeCallbackPath("/ar/tv", origin)).toBe("/ar/tv");
  });

  it("rejects external URLs", () => {
    expect(
      resolveSafeCallbackPath("https://evil.example/phish", origin)
    ).toBeNull();
  });
});