import { UnitClientRole } from "@prisma/client";

import { ownerNameHasCoOwnerSeparator } from "@/lib/clients/split-owner-names";
import type { ClientOwnerSplitPlan } from "@/lib/clients/split-co-owners-migration";
import { namesMatch } from "@/lib/utils/arabic-normalize";
import { prisma } from "@/lib/prisma";

export type BulkOwnerSplitClient = Pick<typeof prisma, "client" | "unitClient">;

async function findReusableCoOwnerClientId(
  tx: BulkOwnerSplitClient,
  coOwnerName: string,
  primaryClientId: string,
  createdInBatch: Map<string, string>
): Promise<string> {
  const normalizedBatch = [...createdInBatch.entries()].find(([name]) =>
    namesMatch(name, coOwnerName)
  );
  if (normalizedBatch) return normalizedBatch[1];

  const existing = await tx.client.findMany({
    where: { deletedAt: null, id: { not: primaryClientId } },
    select: { id: true, name: true },
    take: 5000,
  });
  const match = existing.find((row) => namesMatch(row.name, coOwnerName));
  if (match) {
    createdInBatch.set(coOwnerName, match.id);
    return match.id;
  }

  const created = await tx.client.create({
    data: { name: coOwnerName.trim() },
  });
  createdInBatch.set(coOwnerName, created.id);
  return created.id;
}

async function ensurePrimaryUnitClientLink(
  tx: BulkOwnerSplitClient,
  unitId: string,
  primaryClientId: string
) {
  const primaryLink = await tx.unitClient.findFirst({
    where: { unitId, clientId: primaryClientId },
  });
  if (!primaryLink) {
    await tx.unitClient.create({
      data: {
        unitId,
        clientId: primaryClientId,
        role: UnitClientRole.PRIMARY,
        position: 0,
      },
    });
    return;
  }
  if (primaryLink.role !== UnitClientRole.PRIMARY) {
    await tx.unitClient.update({
      where: { id: primaryLink.id },
      data: { role: UnitClientRole.PRIMARY, position: 0 },
    });
  }
}

async function linkCoOwnersOnUnit(
  tx: BulkOwnerSplitClient,
  input: {
    unitId: string;
    primaryClientId: string;
    coOwnerClientIds: Array<{ name: string; id: string }>;
  }
): Promise<number> {
  await ensurePrimaryUnitClientLink(tx, input.unitId, input.primaryClientId);

  const existing = await tx.unitClient.findMany({
    where: { unitId: input.unitId, role: UnitClientRole.CO_OWNER },
    include: { client: { select: { id: true, name: true } } },
  });

  const maxPosition = await tx.unitClient.aggregate({
    where: { unitId: input.unitId },
    _max: { position: true },
  });
  let position = (maxPosition._max.position ?? -1) + 1;

  let linked = 0;
  for (const coOwner of input.coOwnerClientIds) {
    const alreadyLinked = existing.some(
      (row) =>
        row.clientId === coOwner.id || namesMatch(row.client.name, coOwner.name)
    );
    if (alreadyLinked) continue;

    await tx.unitClient.create({
      data: {
        unitId: input.unitId,
        clientId: coOwner.id,
        role: UnitClientRole.CO_OWNER,
        position,
      },
    });
    position += 1;
    linked += 1;
  }

  return linked;
}

/**
 * Apply one grouped client split: reuse/create co-owner clients once, link every unit, rename primary last.
 */
export async function applyClientOwnerSplitPlan(
  tx: BulkOwnerSplitClient,
  plan: Extract<ClientOwnerSplitPlan, { kind: "split" }>
): Promise<{ unitsUpdated: number; linksCreated: number }> {
  const createdInBatch = new Map<string, string>();
  const coOwnerClientIds: Array<{ name: string; id: string }> = [];

  for (const coName of plan.coOwnerNames) {
    const id = await findReusableCoOwnerClientId(
      tx,
      coName,
      plan.clientId,
      createdInBatch
    );
    coOwnerClientIds.push({ name: coName, id });
  }

  let linksCreated = 0;
  let unitsUpdated = 0;

  for (const unit of plan.units) {
    const created = await linkCoOwnersOnUnit(tx, {
      unitId: unit.unitId,
      primaryClientId: plan.clientId,
      coOwnerClientIds,
    });
    if (created > 0) {
      unitsUpdated += 1;
      linksCreated += created;
    }
  }

  const current = await tx.client.findUnique({
    where: { id: plan.clientId },
    select: { name: true },
  });
  const shouldRename =
    current &&
    (ownerNameHasCoOwnerSeparator(current.name) ||
      !namesMatch(current.name, plan.afterPrimary));

  if (shouldRename) {
    await tx.client.update({
      where: { id: plan.clientId },
      data: { name: plan.afterPrimary },
    });
  }

  return { unitsUpdated, linksCreated };
}