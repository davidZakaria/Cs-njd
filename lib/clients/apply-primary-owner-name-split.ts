import { UnitClientRole } from "@prisma/client";

import { splitOwnerNames } from "@/lib/clients/split-owner-names";
import { prisma } from "@/lib/prisma";

export type OwnerNameSplitClient = Pick<typeof prisma, "client" | "unitClient">;

/**
 * Persist a primary client name, splitting merged co-owners into separate client rows when needed.
 * Skips creating new co-owner links when the unit already has CO_OWNER rows (idempotent).
 */
export async function applyPrimaryOwnerNameSplit(
  tx: OwnerNameSplitClient,
  input: {
    unitId: string;
    primaryClientId: string;
    rawName: string;
  }
): Promise<{ primaryName: string; coOwnersLinked: number }> {
  const { primary, coOwners } = splitOwnerNames(input.rawName);

  await tx.client.update({
    where: { id: input.primaryClientId },
    data: { name: primary },
  });

  if (coOwners.length === 0) {
    return { primaryName: primary, coOwnersLinked: 0 };
  }

  const existingCoOwnerCount = await tx.unitClient.count({
    where: { unitId: input.unitId, role: UnitClientRole.CO_OWNER },
  });
  if (existingCoOwnerCount > 0) {
    return { primaryName: primary, coOwnersLinked: 0 };
  }

  const primaryLink = await tx.unitClient.findFirst({
    where: { unitId: input.unitId, clientId: input.primaryClientId },
  });
  if (!primaryLink) {
    await tx.unitClient.create({
      data: {
        unitId: input.unitId,
        clientId: input.primaryClientId,
        role: UnitClientRole.PRIMARY,
        position: 0,
      },
    });
  } else if (primaryLink.role !== UnitClientRole.PRIMARY) {
    await tx.unitClient.update({
      where: { id: primaryLink.id },
      data: { role: UnitClientRole.PRIMARY, position: 0 },
    });
  }

  const maxPosition = await tx.unitClient.aggregate({
    where: { unitId: input.unitId },
    _max: { position: true },
  });
  let position = (maxPosition._max.position ?? -1) + 1;

  let coOwnersLinked = 0;
  for (const coName of coOwners) {
    const coClient = await tx.client.create({
      data: { name: coName },
    });
    await tx.unitClient.create({
      data: {
        unitId: input.unitId,
        clientId: coClient.id,
        role: UnitClientRole.CO_OWNER,
        position,
      },
    });
    position += 1;
    coOwnersLinked += 1;
  }

  return { primaryName: primary, coOwnersLinked };
}