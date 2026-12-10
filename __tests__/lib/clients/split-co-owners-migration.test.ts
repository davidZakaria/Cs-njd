import { UnitClientRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  buildSplitCoOwnerCandidates,
  formatSplitCoOwnerSummary,
} from "@/lib/clients/split-co-owners-migration";

describe("split co-owners migration", () => {
  const baseUnit = {
    id: "u1",
    unitCode: "A-101",
    clientId: "c1",
    project: { name: "جرين" },
    client: { id: "c1", name: "Primary / Co" },
    unitClients: [] as Array<{ role: UnitClientRole }>,
  };

  it("builds candidates when no co-owner links exist", () => {
    const rows = buildSplitCoOwnerCandidates([baseUnit]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.afterPrimary).toBe("Primary");
    expect(rows[0]?.afterCoOwners).toEqual(["Co"]);
  });

  it("skips units that already have co-owner links", () => {
    const rows = buildSplitCoOwnerCandidates([
      {
        ...baseUnit,
        unitClients: [{ role: UnitClientRole.CO_OWNER }],
      },
    ]);
    expect(rows).toHaveLength(0);
  });

  it("flags more than two name parts as edge cases", () => {
    const rows = buildSplitCoOwnerCandidates([
      {
        ...baseUnit,
        client: { id: "c1", name: "A / B / C" },
      },
    ]);
    expect(rows[0]?.edgeCase).toContain("more_than_two_parts");
  });

  it("formats dry-run summary with sample pairs", () => {
    const summary = formatSplitCoOwnerSummary(buildSplitCoOwnerCandidates([baseUnit]));
    expect(summary).toContain("Would split: 1");
    expect(summary).toContain('[A-101] "Primary / Co" → "Primary | Co"');
  });
});