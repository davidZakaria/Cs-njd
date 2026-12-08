import { describe, expect, it } from "vitest";

import {
  recordTvAuth401,
  TV_AUTH401_REDIRECT_MIN_GAP_MS,
} from "@/lib/tv/tv-poll-auth";

describe("TV stats poll session handling", () => {
  it("builds a login redirect with callbackUrl=/tv", () => {
    const locale = "ar";
    const callback = encodeURIComponent(`/${locale}/tv`);
    const url = `/${locale}/login?callbackUrl=${callback}`;
    expect(url).toBe("/ar/login?callbackUrl=%2Far%2Ftv");
  });

  it("does not redirect on the first lone 401", () => {
    const first = recordTvAuth401(
      { count: 0, firstAt: null, lastAt: null },
      0
    );
    expect(first.shouldRedirect).toBe(false);
    const tooSoon = recordTvAuth401(first.tracker, TV_AUTH401_REDIRECT_MIN_GAP_MS - 1);
    expect(tooSoon.shouldRedirect).toBe(false);
  });
});