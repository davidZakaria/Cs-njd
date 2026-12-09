import { numberingSystemForLocale } from "@/lib/format/locale-display";

/** Business timezone for NJD CRM (Egypt). DB timestamps remain UTC. */
export const APP_DISPLAY_TIME_ZONE = "Africa/Cairo";

const LOCALE_MAP: Record<string, string> = {
  en: "en-GB",
  ar: "ar-EG",
};

export function resolveIntlLocale(locale: string): string {
  return LOCALE_MAP[locale] ?? locale;
}

const DEFAULT_OPTIONS: Intl.DateTimeFormatOptions = {
  timeZone: APP_DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
};

/**
 * `Date#toLocaleString` / `toLocaleDateString` build a brand-new Intl.DateTimeFormat on
 * every call, which is very slow once a time zone is set (tens of microseconds each).
 * Tables format thousands of dates per render (on the server and again in the browser),
 * so reuse one formatter per locale + options. Output is identical.
 */
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();

function cachedDateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = dateTimeFormatCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    if (dateTimeFormatCache.size > 200) dateTimeFormatCache.clear();
    dateTimeFormatCache.set(key, formatter);
  }
  return formatter;
}

function usesDateOrTimeStyle(options?: Intl.DateTimeFormatOptions): boolean {
  return options?.dateStyle !== undefined || options?.timeStyle !== undefined;
}

export function formatDateTime(
  value: Date | string | number,
  locale: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const formatOptions: Intl.DateTimeFormatOptions = usesDateOrTimeStyle(options)
    ? { timeZone: APP_DISPLAY_TIME_ZONE, ...options }
    : { ...DEFAULT_OPTIONS, ...options };

  return cachedDateTimeFormat(resolveIntlLocale(locale), {
    numberingSystem: numberingSystemForLocale(locale),
    ...formatOptions,
  }).format(date);
}

/** Calendar day in Egypt (YYYY-MM-DD) for digest dedupe keys. */
export function cairoCalendarDayKey(value: Date): string {
  return cachedDateTimeFormat("en-CA", {
    timeZone: APP_DISPLAY_TIME_ZONE,
  }).format(value);
}

/** Consistent app date label (e.g. en: "15 Nov 2026", ar: Egypt locale medium). */
export function formatDisplayDate(
  value: Date | string | number,
  locale: string
): string {
  return formatDateTime(value, locale, { dateStyle: "medium" });
}

/** Medium calendar date and short local time in Egypt (e.g. en: "9 Dec 2026, 16:00"). */
export function formatDisplayDateTime(
  value: Date | string | number,
  locale: string
): string {
  return formatDateTime(value, locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatDate(
  value: Date | string | number,
  locale: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const formatOptions: Intl.DateTimeFormatOptions = {
    timeZone: APP_DISPLAY_TIME_ZONE,
    numberingSystem: numberingSystemForLocale(locale),
    ...options,
  };

  // `toLocaleDateString` only adds its date defaults when no *date* field is given, while
  // Intl.DateTimeFormat also counts time fields. Cache only the cases where both agree.
  const hasDateField =
    formatOptions.dateStyle !== undefined ||
    formatOptions.year !== undefined ||
    formatOptions.month !== undefined ||
    formatOptions.day !== undefined ||
    formatOptions.weekday !== undefined;
  const hasTimeField =
    formatOptions.timeStyle !== undefined ||
    formatOptions.hour !== undefined ||
    formatOptions.minute !== undefined ||
    formatOptions.second !== undefined ||
    formatOptions.dayPeriod !== undefined ||
    formatOptions.fractionalSecondDigits !== undefined ||
    formatOptions.timeZoneName !== undefined ||
    formatOptions.hourCycle !== undefined ||
    formatOptions.hour12 !== undefined;
  if (formatOptions.timeStyle !== undefined || (hasTimeField && !hasDateField)) {
    return date.toLocaleDateString(resolveIntlLocale(locale), formatOptions);
  }

  return cachedDateTimeFormat(resolveIntlLocale(locale), formatOptions).format(date);
}
