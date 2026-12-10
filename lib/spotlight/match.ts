import { maskPhoneForDisplay } from "@/lib/audit/mask-sensitive";
import { digitsToWestern, localeAgnosticIncludes } from "@/lib/format/locale-display";
import {
  normalizeNationalId,
  normalizePhone,
} from "@/lib/utils/arabic-normalize";

import {
  normalizeArabicPreservingWords,
  normalizeUnitCodeForSearch,
  splitSpotlightNameQueryWords,
} from "@/lib/spotlight/normalize";

export const SPOTLIGHT_RESULT_LIMIT = 10;

export enum SpotlightRankTier {
  ExactUnitCode = 0,
  UnitCodeStartsWith = 1,
  OwnerNameStartsWith = 2,
  Other = 3,
}

export type SpotlightClientRow = {
  name: string;
  phone1: string | null;
  phone2: string | null;
  nationalId: string | null;
  phones: string[];
};

export type SpotlightUnitRow = {
  id: string;
  unitCode: string;
  updatedAt: Date;
  projectName: string;
  primaryClient: SpotlightClientRow | null;
  coOwnerClients: SpotlightClientRow[];
};

export type SpotlightMatchMeta = {
  tier: SpotlightRankTier;
  matchedCoOwnerName?: string;
  matchedMaskedPhone?: string;
  primaryClientName: string;
};

export function unitCodeSearchMatches(query: string, unitCode: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  if (localeAgnosticIncludes(unitCode, trimmed)) return true;
  const normalizedQuery = normalizeUnitCodeForSearch(trimmed);
  const normalizedCode = normalizeUnitCodeForSearch(unitCode);
  if (!normalizedQuery || !normalizedCode) return false;
  return normalizedCode.includes(normalizedQuery);
}

export function unitCodeRankTier(
  query: string,
  unitCode: string
): SpotlightRankTier | null {
  if (!unitCodeSearchMatches(query, unitCode)) return null;

  const normalizedQuery = normalizeUnitCodeForSearch(query.trim());
  const normalizedCode = normalizeUnitCodeForSearch(unitCode);
  if (normalizedQuery && normalizedCode && normalizedQuery === normalizedCode) {
    return SpotlightRankTier.ExactUnitCode;
  }
  if (
    normalizedQuery &&
    normalizedCode &&
    normalizedCode.startsWith(normalizedQuery)
  ) {
    return SpotlightRankTier.UnitCodeStartsWith;
  }
  if (localeAgnosticIncludes(unitCode, query.trim())) {
    const rawLower = query.trim().toLowerCase();
    const codeLower = unitCode.toLowerCase();
    if (codeLower === rawLower) return SpotlightRankTier.ExactUnitCode;
    if (codeLower.startsWith(rawLower)) return SpotlightRankTier.UnitCodeStartsWith;
  }
  return SpotlightRankTier.Other;
}

export function nameMatchesSpotlightQuery(query: string, name: string): boolean {
  const words = splitSpotlightNameQueryWords(query);
  if (words.length === 0) return false;
  const normalizedName = normalizeArabicPreservingWords(name);
  return words.every((word) => normalizedName.includes(word));
}

export function nameStartsWithSpotlightQuery(
  query: string,
  name: string
): boolean {
  const queryNorm = normalizeArabicPreservingWords(query.trim());
  const nameNorm = normalizeArabicPreservingWords(name);
  if (!queryNorm || !nameNorm) return false;
  return nameNorm.startsWith(queryNorm);
}

function spotlightQueryPhoneDigits(query: string): string {
  return normalizePhone(digitsToWestern(query));
}

export function phoneMatchesSpotlightQuery(
  query: string,
  phone: string | null | undefined
): boolean {
  const qNorm = spotlightQueryPhoneDigits(query);
  if (qNorm.length < 3) return false;
  const stored = normalizePhone(phone);
  if (!stored) return false;
  return stored.includes(qNorm);
}

export function nationalIdMatchesSpotlightQuery(
  query: string,
  nationalId: string | null | undefined
): boolean {
  const q = normalizeNationalId(digitsToWestern(query));
  if (q.length < 2) return false;
  const stored = normalizeNationalId(nationalId);
  if (!stored) return false;
  return stored.includes(q);
}

function betterTier(
  current: SpotlightRankTier,
  candidate: SpotlightRankTier
): SpotlightRankTier {
  return candidate < current ? candidate : current;
}

function clientPhoneValues(client: SpotlightClientRow): string[] {
  const values = [
    client.phone1,
    client.phone2,
    ...client.phones,
  ].filter((value): value is string => Boolean(value));
  return values;
}

export function evaluateSpotlightUnitMatch(
  query: string,
  unit: SpotlightUnitRow
): SpotlightMatchMeta | null {
  const trimmed = query.trim();
  if (trimmed.length < 2) return null;

  const primaryName = unit.primaryClient?.name ?? "—";
  let tier = SpotlightRankTier.Other;
  let matched = false;
  let matchedCoOwnerName: string | undefined;
  let matchedMaskedPhone: string | undefined;

  const codeTier = unitCodeRankTier(trimmed, unit.unitCode);
  if (codeTier !== null) {
    matched = true;
    tier = betterTier(tier, codeTier);
  }

  if (unit.primaryClient) {
    if (nameMatchesSpotlightQuery(trimmed, unit.primaryClient.name)) {
      matched = true;
      if (nameStartsWithSpotlightQuery(trimmed, unit.primaryClient.name)) {
        tier = betterTier(tier, SpotlightRankTier.OwnerNameStartsWith);
      }
    }
    if (nationalIdMatchesSpotlightQuery(trimmed, unit.primaryClient.nationalId)) {
      matched = true;
    }
    for (const phone of clientPhoneValues(unit.primaryClient)) {
      if (phoneMatchesSpotlightQuery(trimmed, phone)) {
        matched = true;
        matchedMaskedPhone = maskPhoneForDisplay(phone);
        break;
      }
    }
  }

  for (const coOwner of unit.coOwnerClients) {
    let coMatched = false;
    let coTier = SpotlightRankTier.Other;
    if (nameMatchesSpotlightQuery(trimmed, coOwner.name)) {
      coMatched = true;
      if (nameStartsWithSpotlightQuery(trimmed, coOwner.name)) {
        coTier = SpotlightRankTier.OwnerNameStartsWith;
      }
    }
    if (nationalIdMatchesSpotlightQuery(trimmed, coOwner.nationalId)) {
      coMatched = true;
    }
    for (const phone of clientPhoneValues(coOwner)) {
      if (phoneMatchesSpotlightQuery(trimmed, phone)) {
        coMatched = true;
        if (!matchedMaskedPhone) {
          matchedMaskedPhone = maskPhoneForDisplay(phone);
        }
        break;
      }
    }
    if (coMatched) {
      matched = true;
      matchedCoOwnerName = coOwner.name;
      tier = betterTier(tier, coTier);
    }
  }

  if (!matched) return null;

  return {
    tier,
    matchedCoOwnerName,
    matchedMaskedPhone,
    primaryClientName: primaryName,
  };
}

export function sortSpotlightMatches(
  a: { tier: SpotlightRankTier; updatedAt: Date },
  b: { tier: SpotlightRankTier; updatedAt: Date }
): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  return b.updatedAt.getTime() - a.updatedAt.getTime();
}