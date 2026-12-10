/**
 * Data migration: split merged primary owner names into co-owner UnitClient rows.
 *
 * Default is DRY-RUN (summary only). Writes only with --apply (inside a transaction).
 *
 *   npx tsx scripts/split-co-owners.ts
 *   npx tsx scripts/split-co-owners.ts --apply
 *
 * Do not run against production without explicit owner approval.
 */
import "dotenv/config";

import { UnitClientRole } from "@prisma/client";

import { applyPrimaryOwnerNameSplit } from "../lib/clients/apply-primary-owner-name-split";
import {
  buildSplitCoOwnerCandidates,
  formatSplitCoOwnerSummary,
  type UnitRowForSplitMigration,
} from "../lib/clients/split-co-owners-migration";
import { prisma } from "../lib/prisma";

async function loadUnits(): Promise<UnitRowForSplitMigration[]> {
  return prisma.unit.findMany({
    where: { deletedAt: null, clientId: { not: null } },
    select: {
      id: true,
      unitCode: true,
      clientId: true,
      project: { select: { name: true } },
      client: { select: { id: true, name: true } },
      unitClients: { select: { role: true } },
    },
  });
}

async function main() {
  const apply = process.argv.includes("--apply");
  const allUnits = await loadUnits();
  const candidates = buildSplitCoOwnerCandidates(allUnits);

  console.log(`Units scanned: ${allUnits.length}`);
  console.log(formatSplitCoOwnerSummary(candidates));

  if (!apply) {
    console.log("\nDry run only. Re-run with --apply to write changes.");
    return;
  }

  let updated = 0;
  let skipped = 0;

  await prisma.$transaction(async (tx) => {
    for (const row of candidates) {
      const unit = await tx.unit.findUnique({
        where: { id: row.unitId },
        select: {
          id: true,
          clientId: true,
          unitClients: { where: { role: UnitClientRole.CO_OWNER }, select: { id: true } },
        },
      });
      if (!unit?.clientId) {
        skipped += 1;
        continue;
      }
      if (unit.unitClients.length > 0) {
        skipped += 1;
        continue;
      }

      const client = await tx.client.findUnique({
        where: { id: unit.clientId },
        select: { name: true },
      });
      if (!client) {
        skipped += 1;
        continue;
      }

      const result = await applyPrimaryOwnerNameSplit(tx, {
        unitId: row.unitId,
        primaryClientId: unit.clientId,
        rawName: client.name,
      });
      if (result.coOwnersLinked > 0) {
        updated += 1;
      } else {
        skipped += 1;
      }
    }
  });

  console.log(`\nApply complete. Units split: ${updated}. Skipped: ${skipped}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });