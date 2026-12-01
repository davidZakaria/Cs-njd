/** Parse `yyyy-MM-dd` from date pickers as noon UTC (stable Cairo calendar day in UI). */
export function parseFollowUpCalendarDay(
  value: FormDataEntryValue | null | undefined
): Date | null {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return null;
  }
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

export function followUpDateToInputValue(
  value: Date | string | null | undefined
): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Start of today in UTC (calendar pickers use UTC noon for stored days). */
function startOfTodayUtc(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
}

export function isFollowUpDateInPast(
  value: FormDataEntryValue | null | undefined
): boolean {
  const parsed = parseFollowUpCalendarDay(value);
  if (!parsed) return false;
  return parsed.getTime() < startOfTodayUtc().getTime();
}