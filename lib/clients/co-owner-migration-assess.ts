import { splitOwnerNames } from "@/lib/clients/split-owner-names";

/** Wording that suggests a note/guardianship fragment, not a person name. */
export const CO_OWNER_MIGRATION_NOTE_MARKERS = [
  "بولايه",
  "بولاية",
  "مراجعه",
  "مراجعة",
  "انتظار",
  "القانونيه",
  "القانونية",
  "ملحق",
] as const;

export type CoOwnerMigrationAssessResult =
  | { ok: true; primary: string; coOwners: string[] }
  | { ok: false; reason: string };

function partLooksLikeNoteFragment(part: string): string | null {
  const trimmed = part.trim();
  if (!trimmed) return "empty_part";

  const lower = trimmed.toLowerCase();
  for (const marker of CO_OWNER_MIGRATION_NOTE_MARKERS) {
    if (lower.includes(marker.toLowerCase())) return marker;
  }

  if (trimmed.split(/\s+/).filter(Boolean).length === 1) {
    return "single_word_part";
  }

  if (/^[^\s]{1,4}\.[^\s]+$/u.test(trimmed)) {
    return "abbreviation_with_dot";
  }

  return null;
}

export function assessOwnerNameForCoOwnerMigration(
  name: string
): CoOwnerMigrationAssessResult {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, reason: "empty_name" };
  }

  const { primary, coOwners } = splitOwnerNames(trimmed);
  if (coOwners.length === 0) {
    return { ok: false, reason: "no_separator" };
  }

  for (const part of [primary, ...coOwners]) {
    const fragment = partLooksLikeNoteFragment(part);
    if (fragment) {
      return { ok: false, reason: fragment };
    }
  }

  return { ok: true, primary, coOwners };
}