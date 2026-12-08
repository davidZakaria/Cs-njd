import { APP_DISPLAY_TIME_ZONE } from "@/lib/format/datetime";
import { formatLocaleInteger } from "@/lib/format/locale-display";

const TV_NUMBER_LOCALE = "en";

export function formatTvInteger(value: number): string {
  return formatLocaleInteger(value, TV_NUMBER_LOCALE);
}

export function formatTvClock(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_DISPLAY_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    numberingSystem: "latn",
  }).format(date);
}

export function formatTvUpdatedAt(iso: string, uiLocale: string): string {
  const intlLocale = uiLocale === "ar" ? "ar-EG" : "en-GB";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: APP_DISPLAY_TIME_ZONE,
    day: "numeric",
    month: uiLocale === "ar" ? "long" : "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    numberingSystem: "latn",
  }).format(new Date(iso));
}