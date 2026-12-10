import type { UnitClientRole } from "@prisma/client";

import type {
  SpotlightClientRow,
  SpotlightUnitRow,
} from "@/lib/spotlight/match";

type RawClient = {
  name: string;
  phone1: string | null;
  phone2: string | null;
  nationalId: string | null;
  deletedAt: Date | null;
  phones: { phone: string }[];
};

type RawUnitClient = {
  role: UnitClientRole;
  client: RawClient;
};

export type RawSpotlightUnit = {
  id: string;
  unitCode: string;
  updatedAt: Date;
  project: { name: string };
  client: RawClient | null;
  unitClients: RawUnitClient[];
};

function toClientRow(client: RawClient | null | undefined): SpotlightClientRow | null {
  if (!client || client.deletedAt) return null;
  return {
    name: client.name,
    phone1: client.phone1,
    phone2: client.phone2,
    nationalId: client.nationalId,
    phones: client.phones.map((row) => row.phone),
  };
}

export function mapRawSpotlightUnit(unit: RawSpotlightUnit): SpotlightUnitRow {
  const links = unit.unitClients ?? [];
  const primaryLink = links.find((link) => link.role === "PRIMARY");
  const primaryClient =
    toClientRow(primaryLink?.client) ?? toClientRow(unit.client);

  const coOwnerClients = links
    .filter((link) => link.role === "CO_OWNER")
    .map((link) => toClientRow(link.client))
    .filter((client): client is SpotlightClientRow => client !== null);

  return {
    id: unit.id,
    unitCode: unit.unitCode,
    updatedAt: unit.updatedAt,
    projectName: unit.project.name,
    primaryClient,
    coOwnerClients,
  };
}