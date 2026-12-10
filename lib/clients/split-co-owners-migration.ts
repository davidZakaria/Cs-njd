import { UnitClientRole } from "@prisma/client";

import { splitOwnerNames } from "@/lib/clients/split-owner-names";

export type SplitCoOwnerCandidate = {
  unitId: string;
  unitCode: string;
  projectName: string;
  clientId: string;
  beforeName: string;
  afterPrimary: string;
  afterCoOwners: string[];
  partCount: number;
  edgeCase?: string;
};

export type UnitRowForSplitMigration = {
  id: string;
  unitCode: string;
  clientId: string | null;
  project: { name: string };
  client: { id: string; name: string } | null;
  unitClients: Array<{ role: UnitClientRole }>;
};

export function buildSplitCoOwnerCandidates(
  units: UnitRowForSplitMigration[]
): SplitCoOwnerCandidate[] {
  const candidates: SplitCoOwnerCandidate[] = [];

  for (const unit of units) {
    const client = unit.client;
    if (!client || !unit.clientId) continue;

    const hasCoOwnerLinks = unit.unitClients.some(
      (link) => link.role === UnitClientRole.CO_OWNER
    );
    if (hasCoOwnerLinks) continue;

    const { primary, coOwners } = splitOwnerNames(client.name);
    if (coOwners.length === 0) continue;

    const partCount = 1 + coOwners.length;
    let edgeCase: string | undefined;
    if (partCount > 2) edgeCase = `more_than_two_parts:${partCount}`;
    if (/\s*\/\s*\/\s*/.test(client.name)) edgeCase = "double_slash";
    if (client.name.trim() !== client.name) edgeCase = "outer_whitespace";

    candidates.push({
      unitId: unit.id,
      unitCode: unit.unitCode,
      projectName: unit.project.name,
      clientId: client.id,
      beforeName: client.name,
      afterPrimary: primary,
      afterCoOwners: coOwners,
      partCount,
      edgeCase,
    });
  }

  return candidates;
}

export function formatSplitCoOwnerSummary(candidates: SplitCoOwnerCandidate[]): string {
  const lines: string[] = [];
  lines.push(`Total rows scanned (candidates): ${candidates.length}`);
  lines.push(`Would split: ${candidates.length}`);

  const edgeCases = candidates.filter((c) => c.edgeCase);
  if (edgeCases.length > 0) {
    lines.push(`Edge cases flagged: ${edgeCases.length}`);
    for (const row of edgeCases.slice(0, 10)) {
      lines.push(
        `  - ${row.unitCode} (${row.edgeCase}): "${row.beforeName}" → primary "${row.afterPrimary}" + ${row.afterCoOwners.length} co-owner(s)`
      );
    }
  }

  lines.push("Sample (up to 30 name-only before/after):");
  for (const row of candidates.slice(0, 30)) {
    const after =
      row.afterCoOwners.length > 0
        ? `${row.afterPrimary} | ${row.afterCoOwners.join(" | ")}`
        : row.afterPrimary;
    lines.push(`  [${row.unitCode}] "${row.beforeName}" → "${after}"`);
  }

  return lines.join("\n");
}