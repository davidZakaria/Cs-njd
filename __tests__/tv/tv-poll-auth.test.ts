import { describe, expect, it } from "vitest";

import {
  clearTvAuth401Tracker,
  createTvAuth401Tracker,
  recordTvAuth401,
  TV_AUTH401_REDIRECT_MIN_GAP_MS,
  TV_AUTH401_REDIRECT_THRESHOLD,
} from "@/lib/tv/tv-poll-auth";

describe("TV auth 401 redirect policy", () => {
  it("requires two 401s at least 30s apart", () => {
    const t0 = 1_000_000;
    let tracker = createTvAuth401Tracker();

    ({ tracker } = recordTvAuth401(tracker, t0));
    expect(recordTvAuth401(tracker, t0 + 5_000).shouldRedirect).toBe(false);

    const second = recordTvAuth401(tracker, t0 + TV_AUTH401_REDIRECT_MIN_GAP_MS);
    expect(second.shouldRedirect).toBe(true);
    expect(TV_AUTH401_REDIRECT_THRESHOLD).toBe(2);
  });

  it("clears tracker after a successful poll", () => {
    let tracker = recordTvAuth401(createTvAuth401Tracker(), 100).tracker;
    tracker = clearTvAuth401Tracker();
    expect(tracker.count).toBe(0);
  });
});