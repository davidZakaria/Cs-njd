import { describe, expect, it } from "vitest";

import {
  evaluateSpotlightUnitMatch,
  nameMatchesSpotlightQuery,
  phoneMatchesSpotlightQuery,
  sortSpotlightMatches,
  SpotlightRankTier,
  unitCodeRankTier,
  unitCodeSearchMatches,
  type SpotlightUnitRow,
} from "@/lib/spotlight/match";

function sampleUnit(
  overrides: Partial<SpotlightUnitRow> & Pick<SpotlightUnitRow, "id" | "unitCode">
): SpotlightUnitRow {
  return {
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    projectName: "Sample Project",
    primaryClient: {
      name: "Sample Owner Alpha",
      phone1: "01012345678",
      phone2: null,
      nationalId: "29912345678901",
      phones: [],
    },
    coOwnerClients: [],
    ...overrides,
  };
}

describe("spotlight unit code matching", () => {
  const stored = "(H1)(3-1s)";

  it.each([
    "h1 3-1s",
    "H13 1s",
    "(h1)(3-1s)",
    "h131s",
    "(H١)(٣-١s)",
  ])("query %j matches %s", (query) => {
    expect(unitCodeSearchMatches(query, stored)).toBe(true);
  });

  it("ranks exact normalized codes highest", () => {
    expect(unitCodeRankTier("h131s", stored)).toBe(
      SpotlightRankTier.ExactUnitCode
    );
    expect(unitCodeRankTier("h1", stored)).toBe(
      SpotlightRankTier.UnitCodeStartsWith
    );
  });

  it("matches bracketed fake codes", () => {
    expect(unitCodeSearchMatches("r211", "R2-11")).toBe(true);
    expect(unitCodeSearchMatches("(A2)", "[A2]")).toBe(true);
  });
});

describe("spotlight name and phone matching", () => {
  it("matches Arabic names in any word order", () => {
    expect(nameMatchesSpotlightQuery("احمد", "أحمد محمد")).toBe(true);
    expect(nameMatchesSpotlightQuery("محمد احمد", "أحمد محمد")).toBe(true);
  });

  it("matches co-owner and national ID", () => {
    const unit = sampleUnit({
      id: "u1",
      unitCode: "X-1",
      coOwnerClients: [
        {
          name: "Fake Co Owner",
          phone1: null,
          phone2: null,
          nationalId: "28812345678901",
          phones: [],
        },
      ],
    });
    const byCoOwner = evaluateSpotlightUnitMatch("Fake Co", unit);
    expect(byCoOwner?.matchedCoOwnerName).toBe("Fake Co Owner");

    const byNationalId = evaluateSpotlightUnitMatch("28812345678901", unit);
    expect(byNationalId).not.toBeNull();
  });

  it("matches phone digits with masking metadata", () => {
    const unit = sampleUnit({ id: "u2", unitCode: "Y-2" });
    const match = evaluateSpotlightUnitMatch("12345678", unit);
    expect(match?.matchedMaskedPhone).toBe("••••5678");
    expect(phoneMatchesSpotlightQuery("01012345678", "01012345678")).toBe(true);
  });
});

describe("spotlight ranking order", () => {
  it("orders exact unit code before starts-with, then owner prefix, then other", () => {
    const rows = [
      { tier: SpotlightRankTier.Other, updatedAt: new Date("2026-01-03") },
      { tier: SpotlightRankTier.OwnerNameStartsWith, updatedAt: new Date("2026-01-01") },
      { tier: SpotlightRankTier.ExactUnitCode, updatedAt: new Date("2026-01-01") },
      { tier: SpotlightRankTier.UnitCodeStartsWith, updatedAt: new Date("2026-01-05") },
    ];
    rows.sort(sortSpotlightMatches);
    expect(rows.map((row) => row.tier)).toEqual([
      SpotlightRankTier.ExactUnitCode,
      SpotlightRankTier.UnitCodeStartsWith,
      SpotlightRankTier.OwnerNameStartsWith,
      SpotlightRankTier.Other,
    ]);
  });

  it("breaks ties by updatedAt desc", () => {
    const a = {
      tier: SpotlightRankTier.Other,
      updatedAt: new Date("2026-01-01"),
    };
    const b = {
      tier: SpotlightRankTier.Other,
      updatedAt: new Date("2026-01-04"),
    };
    expect(sortSpotlightMatches(a, b)).toBeGreaterThan(0);
  });
});