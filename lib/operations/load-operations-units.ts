import { prisma } from "@/lib/prisma";
import { activeUnitWhere } from "@/lib/prisma";
import { projectNameToSlug } from "@/lib/cases/cases-filter-url";
import { computeOperationsProgress } from "@/lib/operations/operations-progress";
import { mapUnitToOperationsProgressInput } from "@/lib/operations/map-unit-to-progress-input";
import type { Prisma } from "@prisma/client";

export const operationsUnitInclude = {
  project: { select: { name: true } },
  client: { select: { name: true, nationalIdFile: true } },
  agent: { select: { id: true, name: true } },
  unitClients: {
    orderBy: [{ role: "asc" }, { position: "asc" }],
    select: {
      role: true,
      position: true,
      client: { select: { nationalIdFile: true } },
    },
  },
  contractWorkflow: true,
  finishing: true,
} satisfies Prisma.UnitInclude;

export type OperationsUnitRecord = Prisma.UnitGetPayload<{
  include: typeof operationsUnitInclude;
}>;

/**
 * Columns the operations list actually reads (progress input + row fields).
 * The unit detail page still uses the wider `operationsUnitInclude`.
 */
export const operationsListUnitSelect = {
  id: true,
  unitCode: true,
  gracePeriod: true,
  area: true,
  clientId: true,
  agentId: true,
  project: { select: { name: true } },
  client: { select: { name: true, nationalIdFile: true } },
  agent: { select: { id: true, name: true } },
  unitClients: {
    orderBy: [{ role: "asc" }, { position: "asc" }],
    select: {
      role: true,
      position: true,
      client: { select: { nationalIdFile: true } },
    },
  },
  contractWorkflow: {
    select: {
      handoverStatus: true,
      hasPreliminarySaleContract: true,
      hasFinalSaleContract: true,
      hasSignedExtension: true,
      hasSignedProtocol: true,
      signedContractFile: true,
      extensionAnnexFile: true,
      signedProtocolStoredName: true,
      papersReceived: true,
      siteVisitDone: true,
      paperHandoverPreliminaryCopy: true,
      paperHandoverOriginalProtocol: true,
      paperHandoverFinishingPapers: true,
      paperHandoverKeyReceived: true,
      contractUnitUpdateFlags: true,
    },
  },
  finishing: {
    select: {
      packageType: true,
      finishingContractFile: true,
      finishingContractNeedsUnitUpdate: true,
      totalFinishingPrice: true,
      doorFees: true,
      aluminumFees: true,
      pricePerMeter: true,
    },
  },
} satisfies Prisma.UnitSelect;

export type OperationsListUnitRecord = Prisma.UnitGetPayload<{
  select: typeof operationsListUnitSelect;
}>;

export async function loadOperationsProgressUnits() {
  const units = await prisma.unit.findMany({
    where: activeUnitWhere({}),
    select: operationsListUnitSelect,
    orderBy: [{ project: { name: "asc" } }, { unitCode: "asc" }],
  });

  return units.map(mapUnitRecordToRow);
}

export function mapUnitRecordToRow(unit: OperationsListUnitRecord) {
  const progress = computeOperationsProgress(
    mapUnitToOperationsProgressInput({
      gracePeriod: unit.gracePeriod,
      area: unit.area,
      clientId: unit.clientId,
      client: unit.client,
      unitClients: unit.unitClients,
      contractWorkflow: unit.contractWorkflow,
      finishing: unit.finishing,
    })
  );

  return {
    id: unit.id,
    unitCode: unit.unitCode,
    project: unit.project.name,
    projectSlug: projectNameToSlug(unit.project.name),
    clientName: unit.client?.name ?? "—",
    agentId: unit.agentId,
    agentName: unit.agent?.name ?? null,
    handoverStatus: unit.contractWorkflow?.handoverStatus ?? "PENDING",
    progress,
    searchText: [unit.unitCode, unit.project.name, unit.client?.name]
      .filter(Boolean)
      .join(" "),
  };
}

export type OperationsProgressUnitRow = ReturnType<typeof mapUnitRecordToRow>;
