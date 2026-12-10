export const SPOTLIGHT_RECENT_STORAGE_KEY = "njd-spotlight-recent-units-v1";
export const SPOTLIGHT_RECENT_MAX = 5;

export type SpotlightRecentUnit = {
  unitId: string;
  unitCode: string;
  projectName: string;
};

function isRecentEntry(value: unknown): value is SpotlightRecentUnit {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.unitId === "string" &&
    typeof row.unitCode === "string" &&
    typeof row.projectName === "string"
  );
}

export function readSpotlightRecentlyViewed(): SpotlightRecentUnit[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SPOTLIGHT_RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecentEntry).slice(0, SPOTLIGHT_RECENT_MAX);
  } catch {
    return [];
  }
}

export function recordSpotlightRecentlyViewed(entry: SpotlightRecentUnit): void {
  if (typeof window === "undefined") return;
  const existing = readSpotlightRecentlyViewed().filter(
    (item) => item.unitId !== entry.unitId
  );
  const next = [entry, ...existing].slice(0, SPOTLIGHT_RECENT_MAX);
  try {
    window.localStorage.setItem(
      SPOTLIGHT_RECENT_STORAGE_KEY,
      JSON.stringify(next)
    );
  } catch {
    // ignore quota / private mode
  }
}

export function clearSpotlightRecentlyViewed(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SPOTLIGHT_RECENT_STORAGE_KEY);
  } catch {
    // ignore
  }
}