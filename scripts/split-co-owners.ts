/**
 * Data migration: split merged primary owner names into co-owner UnitClient rows.
 *
 * Groups by primary Client so shared owners are split once and every unit is linked.
 * Default is DRY-RUN (summary only). Writes only with --apply (inside a transaction).
 *
 *   npx tsx scripts/split-co-owners.ts
 *   npx tsx scripts/split-co-owners.ts --apply
 *
 * Do not run against production without explicit owner approval.
 */
import "dotenv/config";

import { applyClientOwnerSplitPlan } from "../lib/clients/apply-bulk-client-owner-split";
import {
  buildClientOwnerSplitPlans,
  formatClientOwnerSplitPlans,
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
      unitClients: {
        select: {
          role: true,
          position: true,
          client: { select: { id: true, name: true } },
        },
      },
    },
  });
}

async function main() {
  const apply = process.argv.includes("--apply");
  const allUnits = await loadUnits();
  const plans = buildClientOwnerSplitPlans(allUnits);
  const splitPlans = plans.filter((p) => p.kind === "split");

  console.log(`Units scanned: ${allUnits.length}`);
  console.log(formatClientOwnerSplitPlans(plans));

  if (!apply) {
    console.log("\nDry run only. Re-run with --apply to write changes.");
    return;
  }

  let clientsUpdated = 0;
  let linksCreated = 0;

  await prisma.$transaction(async (tx) => {
    for (const plan of splitPlans) {
      const result = await applyClientOwnerSplitPlan(tx, plan);
      if (result.linksCreated > 0 || plan.units.some((u) => u.action === "link_co_owners")) {
        clientsUpdated += 1;
      }
      linksCreated += result.linksCreated;
    }
  });

  console.log(
    `\nApply complete. Clients processed: ${splitPlans.length}. Clients with new links: ${clientsUpdated}. Co-owner links created: ${linksCreated}.`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });