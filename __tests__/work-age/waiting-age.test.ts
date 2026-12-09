import { describe, expect, it } from "vitest";

import {
  caseIsWaiting,
  computeWaitingAge,
  WAITING_AGE_AMBER_HOURS,
  WAITING_AGE_RED_HOURS,
  waitingAgeLevel,
} from "@/lib/work-age/waiting-age";

const H = 3_600_000;
const now = Date.parse("2026-12-09T12:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("waiting age thresholds", () => {
  it("are 24h amber and 72h red", () => {
    expect(WAITING_AGE_AMBER_HOURS).toBe(24);
    expect(WAITING_AGE_RED_HOURS).toBe(72);
  });

  it("switch colour exactly at the thresholds", () => {
    expect(waitingAgeLevel(24 * H - 1)).toBe("fresh");
    expect(waitingAgeLevel(24 * H)).toBe("amber");
    expect(waitingAgeLevel(72 * H - 1)).toBe("amber");
    expect(waitingAgeLevel(72 * H)).toBe("red");
  });

  it("accept custom thresholds", () => {
    expect(waitingAgeLevel(5 * H, { amberHours: 4, redHours: 8 })).toBe("amber");
  });
});

describe("computeWaitingAge", () => {
  it("shows minutes, then hours, then days", () => {
    expect(computeWaitingAge(ago(10_000), now)).toMatchObject({ value: 1, unit: "minutes" });
    expect(computeWaitingAge(ago(45 * 60_000), now)).toMatchObject({ value: 45, unit: "minutes" });
    expect(computeWaitingAge(ago(5 * H + 59 * 60_000), now)).toMatchObject({
      value: 5,
      unit: "hours",
      level: "fresh",
    });
    expect(computeWaitingAge(ago(30 * H), now)).toMatchObject({
      value: 1,
      unit: "days",
      level: "amber",
    });
    expect(computeWaitingAge(ago(3 * 24 * H + H), now)).toMatchObject({
      value: 3,
      unit: "days",
      level: "red",
    });
  });

  it("treats future timestamps as just now and rejects bad input", () => {
    expect(computeWaitingAge(new Date(now + H), now)).toMatchObject({ value: 1, unit: "minutes" });
    expect(computeWaitingAge("not a date", now)).toBeNull();
    expect(computeWaitingAge(null, now)).toBeNull();
  });
});

describe("caseIsWaiting", () => {
  it("is true for every open status", () => {
    expect(caseIsWaiting("PENDING")).toBe(true);
    expect(caseIsWaiting("ENGINEERING")).toBe(true);
    expect(caseIsWaiting("LEGAL")).toBe(true);
    expect(caseIsWaiting("RESOLVED")).toBe(false);
  });
});
