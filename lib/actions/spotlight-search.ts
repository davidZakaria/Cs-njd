"use server";

import { auth } from "@/lib/auth";
import { isDisplayRoleDenied } from "@/lib/auth/display-action-guard";
import { prisma, activeUnitWhere } from "@/lib/prisma";
import { unitMatchesOwnerSearchQuery } from "@/lib/units/unit-owner-search";
import {
  evaluateSpotlightUnitMatch,
  sortSpotlightMatches,
  SPOTLIGHT_RESULT_LIMIT,
  SpotlightRankTier,
  unitCodeRankTier,
  type SpotlightMatchMeta,
} from "@/lib/spotlight/match";
import {
  mapRawSpotlightUnit,
  type RawSpotlightUnit,
} from "@/lib/spotlight/map-unit-rows";

export type SpotlightSearchResult = {
  unitId: string;
  unitCode: string;
  clientName: string;
  projectName: string;
  matchedCoOwnerName?: string;
  matchedMaskedPhone?: string;
};

const spotlightUnitSelect = {
  id: true,
  unitCode: true,
  updatedAt: true,
  project: { select: { name: true } },
  client: {
    select: {
      name: true,
      phone1: true,
      phone2: true,
      nationalId: true,
      deletedAt: true,
      phones: { select: { phone: true } },
    },
  },
  unitClients: {
    select: {
      role: true,
      client: {
        select: {
          name: true,
          phone1: true,
          phone2: true,
          nationalId: true,
          deletedAt: true,
          phones: { select: { phone: true } },
        },
      },
    },
  },
} as const;

function fallbackMetaFromDbHit(
  query: string,
  unit: ReturnType<typeof mapRawSpotlightUnit>
): SpotlightMatchMeta {
  const codeTier = unitCodeRankTier(query, unit.unitCode);
  return {
    tier: codeTier ?? SpotlightRankTier.Other,
    primaryClientName: unit.primaryClient?.name ?? "—",
  };
}

function toSearchResult(
  unit: ReturnType<typeof mapRawSpotlightUnit>,
  meta: SpotlightMatchMeta
): SpotlightSearchResult {
  return {
    unitId: unit.id,
    unitCode: unit.unitCode,
    clientName: meta.primaryClientName,
    projectName: unit.projectName,
    matchedCoOwnerName: meta.matchedCoOwnerName,
    matchedMaskedPhone: meta.matchedMaskedPhone,
  };
}

async function loadSpotlightUnits(): Promise<ReturnType<typeof mapRawSpotlightUnit>[]> {
  const units = await prisma.unit.findMany({
    where: activeUnitWhere({}),
    select: spotlightUnitSelect,
  });
  return units.map((unit) => mapRawSpotlightUnit(unit as RawSpotlightUnit));
}

export async function searchUnitsSpotlight(
  query: string
): Promise<SpotlightSearchResult[]> {
  const session = await auth();
  if (!session?.user || isDisplayRoleDenied(session.user.role)) return [];

  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const dbHits = await prisma.unit.findMany({
    where: activeUnitWhere(unitMatchesOwnerSearchQuery(trimmed)),
    select: { id: true },
  });
  const dbHitIds = new Set(dbHits.map((row) => row.id));

  const units = await loadSpotlightUnits();
  const matches: Array<{
    unit: ReturnType<typeof mapRawSpotlightUnit>;
    meta: SpotlightMatchMeta;
  }> = [];

  for (const unit of units) {
    const meta = evaluateSpotlightUnitMatch(trimmed, unit);
    if (meta) {
      matches.push({ unit, meta });
      continue;
    }
    if (dbHitIds.has(unit.id)) {
      matches.push({ unit, meta: fallbackMetaFromDbHit(trimmed, unit) });
    }
  }

  matches.sort((a, b) =>
    sortSpotlightMatches(
      { tier: a.meta.tier, updatedAt: a.unit.updatedAt },
      { tier: b.meta.tier, updatedAt: b.unit.updatedAt }
    )
  );

  return matches
    .slice(0, SPOTLIGHT_RESULT_LIMIT)
    .map(({ unit, meta }) => toSearchResult(unit, meta));
}

export async function resolveSpotlightRecentUnits(
  unitIds: string[]
): Promise<SpotlightSearchResult[]> {
  const session = await auth();
  if (!session?.user || isDisplayRoleDenied(session.user.role)) return [];

  const orderedIds = [...new Set(unitIds)].slice(0, 5);
  if (orderedIds.length === 0) return [];

  const units = await prisma.unit.findMany({
    where: activeUnitWhere({ id: { in: orderedIds } }),
    select: spotlightUnitSelect,
  });

  const byId = new Map(
    units.map((unit) => [
      unit.id,
      toSearchResult(
        mapRawSpotlightUnit(unit as RawSpotlightUnit),
        {
          tier: SpotlightRankTier.Other,
          primaryClientName:
            mapRawSpotlightUnit(unit as RawSpotlightUnit).primaryClient?.name ??
            "—",
        }
      ),
    ])
  );

  return orderedIds
    .map((id) => byId.get(id))
    .filter((row): row is SpotlightSearchResult => row !== undefined);
}