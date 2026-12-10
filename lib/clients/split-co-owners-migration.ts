import { UnitClientRole } from "@prisma/client";

import { assessOwnerNameForCoOwnerMigration } from "@/lib/clients/co-owner-migration-assess";
import { ownerNameHasCoOwnerSeparator, splitOwnerNames } from "@/lib/clients/split-owner-names";
import { namesMatch } from "@/lib/utils/arabic-normalize";

export type UnitRowForSplitMigration = {
  id: string;
  unitCode: string;
  clientId: string | null;
  project: { name: string };
  client: { id: string; name: string } | null;
  unitClients: Array<{
    role: UnitClientRole;
    position?: number;
    client: { id: string; name: string };
  }>;
};

export type ClientSplitAffectedUnit = {
  unitId: string;
  unitCode: string;
  projectName: string;
  action: "link_co_owners" | "already_complete";
  missingCoOwnerNames: string[];
};

export type ClientOwnerSplitPlan =
  | {
      kind: "split";
      clientId: string;
      beforeName: string;
      afterPrimary: string;
      coOwnerNames: string[];
      units: ClientSplitAffectedUnit[];
    }
  | {
      kind: "needs_manual_review";
      clientId: string;
      beforeName: string;
      reason: string;
      units: ClientSplitAffectedUnit[];
    }
  | {
      kind: "skip";
      clientId: string;
      beforeName: string;
      reason: string;
    };

function coOwnerNamesFromUnitLinks(unit: UnitRowForSplitMigration): string[] {
  return unit.unitClients
    .filter((link) => link.role === UnitClientRole.CO_OWNER)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((link) => link.client.name.trim())
    .filter(Boolean);
}

function mergeCoOwnerNameLists(lists: string[][]): string[] {
  const out: string[] = [];
  for (const list of lists) {
    for (const name of list) {
      if (!out.some((existing) => namesMatch(existing, name))) {
        out.push(name);
      }
    }
  }
  return out;
}

function unitCoOwnerStatus(
  unit: UnitRowForSplitMigration,
  coOwnerNames: string[]
): ClientSplitAffectedUnit {
  const missing = coOwnerNames.filter(
    (coName) =>
      !unit.unitClients.some(
        (link) =>
          link.role === UnitClientRole.CO_OWNER &&
          namesMatch(link.client.name, coName)
      )
  );
  return {
    unitId: unit.id,
    unitCode: unit.unitCode,
    projectName: unit.project.name,
    action: missing.length > 0 ? "link_co_owners" : "already_complete",
    missingCoOwnerNames: missing,
  };
}

function groupUnitsByPrimaryClient(
  units: UnitRowForSplitMigration[]
): Map<string, UnitRowForSplitMigration[]> {
  const groups = new Map<string, UnitRowForSplitMigration[]>();
  for (const unit of units) {
    if (!unit.clientId || !unit.client) continue;
    const list = groups.get(unit.clientId) ?? [];
    list.push(unit);
    groups.set(unit.clientId, list);
  }
  return groups;
}

export function buildClientOwnerSplitPlans(
  units: UnitRowForSplitMigration[]
): ClientOwnerSplitPlan[] {
  const plans: ClientOwnerSplitPlan[] = [];
  const groups = groupUnitsByPrimaryClient(units);

  for (const [clientId, clientUnits] of groups) {
    const beforeName = clientUnits[0]!.client!.name;
    const unitSummaries = (coNames: string[]) =>
      clientUnits.map((unit) => unitCoOwnerStatus(unit, coNames));

    const assessed = assessOwnerNameForCoOwnerMigration(beforeName);
    if (assessed.ok) {
      const summaries = unitSummaries(assessed.coOwners);
      const needsWork = summaries.some((u) => u.action === "link_co_owners");
      const nameStillMerged = ownerNameHasCoOwnerSeparator(beforeName);

      if (!needsWork && !nameStillMerged) {
        plans.push({
          kind: "skip",
          clientId,
          beforeName,
          reason: "already_split_and_linked",
        });
        continue;
      }

      plans.push({
        kind: "split",
        clientId,
        beforeName,
        afterPrimary: assessed.primary,
        coOwnerNames: assessed.coOwners,
        units: summaries,
      });
      continue;
    }

    if (assessed.reason === "no_separator") {
      const inferred = mergeCoOwnerNameLists(
        clientUnits.map((unit) => coOwnerNamesFromUnitLinks(unit))
      );

      if (inferred.length === 0) {
        plans.push({
          kind: "skip",
          clientId,
          beforeName,
          reason: "no_separator",
        });
        continue;
      }

      const summaries = unitSummaries(inferred);
      const needsWork = summaries.some((u) => u.action === "link_co_owners");
      if (!needsWork) {
        plans.push({
          kind: "skip",
          clientId,
          beforeName,
          reason: "already_linked_inferred_co_owners",
        });
        continue;
      }

      const { primary } = splitOwnerNames(beforeName);
      plans.push({
        kind: "split",
        clientId,
        beforeName,
        afterPrimary: primary || beforeName.trim(),
        coOwnerNames: inferred,
        units: summaries,
      });
      continue;
    }

    plans.push({
      kind: "needs_manual_review",
      clientId,
      beforeName,
      reason: assessed.reason,
      units: clientUnits.map((unit) => ({
        unitId: unit.id,
        unitCode: unit.unitCode,
        projectName: unit.project.name,
        action: "link_co_owners" as const,
        missingCoOwnerNames: [],
      })),
    });
  }

  return plans.sort((a, b) => a.clientId.localeCompare(b.clientId));
}

export function formatClientOwnerSplitPlans(plans: ClientOwnerSplitPlan[]): string {
  const lines: string[] = [];
  const splitPlans = plans.filter((p) => p.kind === "split");
  const reviewPlans = plans.filter((p) => p.kind === "needs_manual_review");
  const skipped = plans.filter((p) => p.kind === "skip");

  lines.push(`Primary clients assessed: ${plans.length}`);
  lines.push(`Would split (grouped by client): ${splitPlans.length}`);
  lines.push(`NEEDS_MANUAL_REVIEW: ${reviewPlans.length}`);
  lines.push(`Skipped: ${skipped.length}`);
  lines.push("");

  for (const plan of plans) {
    if (plan.kind === "split") {
      const afterCo =
        plan.coOwnerNames.length > 0
          ? `${plan.afterPrimary} | ${plan.coOwnerNames.join(" | ")}`
          : plan.afterPrimary;
      lines.push(`Client ${plan.clientId}: SPLIT`);
      lines.push(`  Before: "${plan.beforeName}"`);
      lines.push(`  After:  "${afterCo}"`);
      lines.push(`  Units (${plan.units.length}):`);
      for (const unit of plan.units) {
        const detail =
          unit.action === "already_complete"
            ? "already has co-owner link(s)"
            : `add co-owner(s): ${unit.missingCoOwnerNames.join(", ")}`;
        lines.push(`    - [${unit.unitCode}] ${unit.projectName} — ${detail}`);
      }
      lines.push("");
      continue;
    }

    if (plan.kind === "needs_manual_review") {
      lines.push(`Client ${plan.clientId}: NEEDS_MANUAL_REVIEW (${plan.reason})`);
      lines.push(`  Name: "${plan.beforeName}"`);
      lines.push(`  Units (${plan.units.length}):`);
      for (const unit of plan.units) {
        lines.push(`    - [${unit.unitCode}] ${unit.projectName}`);
      }
      lines.push("");
      continue;
    }

    lines.push(`Client ${plan.clientId}: SKIP (${plan.reason})`);
    lines.push(`  Name: "${plan.beforeName}"`);
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

/** @deprecated Use buildClientOwnerSplitPlans */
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

/** @deprecated Use buildClientOwnerSplitPlans */
export function buildSplitCoOwnerCandidates(
  units: UnitRowForSplitMigration[]
): SplitCoOwnerCandidate[] {
  return buildClientOwnerSplitPlans(units)
    .filter((p): p is Extract<ClientOwnerSplitPlan, { kind: "split" }> => p.kind === "split")
    .flatMap((plan) =>
      plan.units
        .filter((u) => u.action === "link_co_owners")
        .map((unit) => ({
          unitId: unit.unitId,
          unitCode: unit.unitCode,
          projectName: unit.projectName,
          clientId: plan.clientId,
          beforeName: plan.beforeName,
          afterPrimary: plan.afterPrimary,
          afterCoOwners: plan.coOwnerNames,
          partCount: 1 + plan.coOwnerNames.length,
        }))
    );
}

/** @deprecated Use formatClientOwnerSplitPlans */
export function formatSplitCoOwnerSummary(candidates: SplitCoOwnerCandidate[]): string {
  return formatClientOwnerSplitPlans(
    candidates.map((c) => ({
      kind: "split" as const,
      clientId: c.clientId,
      beforeName: c.beforeName,
      afterPrimary: c.afterPrimary,
      coOwnerNames: c.afterCoOwners,
      units: [
        {
          unitId: c.unitId,
          unitCode: c.unitCode,
          projectName: c.projectName,
          action: "link_co_owners" as const,
          missingCoOwnerNames: c.afterCoOwners,
        },
      ],
    }))
  );
}