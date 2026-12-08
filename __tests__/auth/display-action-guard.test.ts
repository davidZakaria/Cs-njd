import { describe, expect, it } from "vitest";

import { isDisplayRoleDenied } from "@/lib/auth/display-action-guard";

describe("DISPLAY action guard", () => {
  it("denies only DISPLAY role", () => {
    expect(isDisplayRoleDenied("DISPLAY")).toBe(true);
    expect(isDisplayRoleDenied("SUPER_ADMIN")).toBe(false);
    expect(isDisplayRoleDenied("CS_AGENT")).toBe(false);
  });
});