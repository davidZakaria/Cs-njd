/**
 * "How long has this been waiting?" for open cases and call logs awaiting a CS reply.
 *
 * Thresholds are product decisions; change them here only.
 */

/** Amber from this many hours of waiting. */
export const WAITING_AGE_AMBER_HOURS = 24;

/** Red from this many hours of waiting. */
export const WAITING_AGE_RED_HOURS = 72;

/** Visible ages re-render this often. */
export const WAITING_AGE_TICK_MS = 60_000;

export type WaitingAgeLevel = "fresh" | "amber" | "red";
export type WaitingAgeUnit = "minutes" | "hours" | "days";

export type WaitingAge = {
  /** Whole units, at least 1 (a call logged seconds ago shows "1m"). */
  value: number;
  unit: WaitingAgeUnit;
  level: WaitingAgeLevel;
  elapsedMs: number;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function waitingAgeLevel(
  elapsedMs: number,
  thresholds: { amberHours: number; redHours: number } = {
    amberHours: WAITING_AGE_AMBER_HOURS,
    redHours: WAITING_AGE_RED_HOURS,
  }
): WaitingAgeLevel {
  if (elapsedMs >= thresholds.redHours * HOUR) return "red";
  if (elapsedMs >= thresholds.amberHours * HOUR) return "amber";
  return "fresh";
}

/** Null when `since` is missing or unparseable. Future timestamps count as just now. */
export function computeWaitingAge(
  since: string | Date | null | undefined,
  now: number
): WaitingAge | null {
  if (!since) return null;
  const at = since instanceof Date ? since.getTime() : Date.parse(since);
  if (!Number.isFinite(at)) return null;
  const elapsedMs = Math.max(0, now - at);
  let unit: WaitingAgeUnit;
  let value: number;
  if (elapsedMs < HOUR) {
    unit = "minutes";
    value = Math.max(1, Math.floor(elapsedMs / MINUTE));
  } else if (elapsedMs < DAY) {
    unit = "hours";
    value = Math.floor(elapsedMs / HOUR);
  } else {
    unit = "days";
    value = Math.floor(elapsedMs / DAY);
  }
  return { value, unit, level: waitingAgeLevel(elapsedMs), elapsedMs };
}

/** Cases count as waiting until they are resolved. */
export function caseIsWaiting(status: string): boolean {
  return status !== "RESOLVED";
}
