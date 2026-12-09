import { describe, expect, it } from "vitest";

import {
  APP_DISPLAY_TIME_ZONE,
  cairoCalendarDayKey,
  formatDate,
  formatDateTime,
  formatDisplayDate,
  formatDisplayDateTime,
  resolveIntlLocale,
} from "@/lib/format/datetime";
import {
  formatLocaleInteger,
  formatLocaleNumber,
  numberingSystemForLocale,
} from "@/lib/format/locale-display";

// Fake timestamps only. The formatters now reuse cached Intl objects; the output must be
// exactly what the per-call `toLocale*String` implementation produced.
const DATES = [
  new Date("2026-01-01T00:00:00.000Z"),
  new Date("2026-06-15T21:59:59.000Z"),
  new Date("2026-12-09T14:05:00.000Z"),
  "2026-03-28T22:30:00.000Z",
  1_800_000_000_000,
];
const LOCALES = ["en", "ar"];

function legacyDateTime(
  value: Date | string | number,
  locale: string,
  options?: Intl.DateTimeFormatOptions
) {
  const date = value instanceof Date ? value : new Date(value);
  const styled = options?.dateStyle !== undefined || options?.timeStyle !== undefined;
  const base: Intl.DateTimeFormatOptions = styled
    ? { timeZone: APP_DISPLAY_TIME_ZONE, ...options }
    : {
        timeZone: APP_DISPLAY_TIME_ZONE,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        ...options,
      };
  return date.toLocaleString(resolveIntlLocale(locale), {
    numberingSystem: numberingSystemForLocale(locale),
    ...base,
  });
}

describe("cached Intl formatters match the per-call implementation", () => {
  it("formatDateTime default, styled and custom options", () => {
    const optionSets: Array<Intl.DateTimeFormatOptions | undefined> = [
      undefined,
      { dateStyle: "medium" },
      { dateStyle: "medium", timeStyle: "short" },
      { month: "short", day: "numeric" },
      { hour: "2-digit", minute: "2-digit", hour12: false },
    ];
    for (const locale of LOCALES) {
      for (const value of DATES) {
        for (const options of optionSets) {
          expect(formatDateTime(value, locale, options)).toBe(
            legacyDateTime(value, locale, options)
          );
          // second call hits the cache
          expect(formatDateTime(value, locale, options)).toBe(
            legacyDateTime(value, locale, options)
          );
        }
      }
    }
  });

  it("formatDisplayDate / formatDisplayDateTime", () => {
    for (const locale of LOCALES) {
      for (const value of DATES) {
        expect(formatDisplayDate(value, locale)).toBe(
          legacyDateTime(value, locale, { dateStyle: "medium" })
        );
        expect(formatDisplayDateTime(value, locale)).toBe(
          legacyDateTime(value, locale, { dateStyle: "medium", timeStyle: "short" })
        );
      }
    }
  });

  it("formatDate with and without options", () => {
    const optionSets: Array<Intl.DateTimeFormatOptions | undefined> = [
      undefined,
      { year: "numeric", month: "short", day: "numeric" },
      { month: "long" },
      { dateStyle: "long" },
      { hour: "numeric", minute: "numeric" },
      { timeStyle: "short" },
    ];
    for (const locale of LOCALES) {
      for (const value of DATES) {
        for (const options of optionSets) {
          const date = value instanceof Date ? value : new Date(value);
          let legacy: string;
          try {
            legacy = date.toLocaleDateString(resolveIntlLocale(locale), {
              timeZone: APP_DISPLAY_TIME_ZONE,
              numberingSystem: numberingSystemForLocale(locale),
              ...options,
            });
          } catch (error) {
            expect(() => formatDate(value, locale, options)).toThrow(
              (error as Error).constructor
            );
            continue;
          }
          expect(formatDate(value, locale, options)).toBe(legacy);
        }
      }
    }
  });

  it("invalid dates still format to an empty string", () => {
    expect(formatDateTime("not-a-date", "en")).toBe("");
    expect(formatDate("not-a-date", "ar")).toBe("");
  });

  it("cairoCalendarDayKey", () => {
    for (const value of DATES) {
      const date = value instanceof Date ? value : new Date(value);
      expect(cairoCalendarDayKey(date)).toBe(
        date.toLocaleDateString("en-CA", { timeZone: APP_DISPLAY_TIME_ZONE })
      );
    }
  });

  it("number formatting", () => {
    for (const locale of LOCALES) {
      for (const n of [0, 7, 1234, 98765.4321, -12.5]) {
        expect(formatLocaleInteger(n, locale)).toBe(
          new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
            numberingSystem: numberingSystemForLocale(locale),
            maximumFractionDigits: 0,
          }).format(n)
        );
        expect(formatLocaleNumber(n, locale, { minimumFractionDigits: 2 })).toBe(
          new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
            numberingSystem: numberingSystemForLocale(locale),
            minimumFractionDigits: 2,
          }).format(n)
        );
      }
    }
  });
});
