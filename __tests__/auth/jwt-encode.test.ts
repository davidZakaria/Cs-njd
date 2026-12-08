import { describe, expect, it } from "vitest";

import { DISPLAY_SESSION_MAX_AGE_SECONDS } from "@/lib/auth/display-session";

describe("DISPLAY session max age constant", () => {
  it("defaults to 30 days for kiosk encode maxAge", () => {
    expect(DISPLAY_SESSION_MAX_AGE_SECONDS).toBe(30 * 24 * 60 * 60);
  });
});