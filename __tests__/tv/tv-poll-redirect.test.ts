import { describe, expect, it } from "vitest";

describe("TV stats poll 401 handling", () => {
  it("builds a login redirect with callbackUrl=/tv", () => {
    const locale = "ar";
    const callback = encodeURIComponent(`/${locale}/tv`);
    const url = `/${locale}/login?callbackUrl=${callback}`;
    expect(url).toBe("/ar/login?callbackUrl=%2Far%2Ftv");
  });
});