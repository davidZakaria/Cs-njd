import { splitOwnerNames } from "@/lib/clients/split-owner-names";

type OwnerLink = {
  role: string;
  position?: number;
  client: { name: string };
};

/**
 * Owner name as it should appear on official documents when a single combined
 * primary-owner field is used. Preserves legacy merged `client.name` strings;
 * after a DB split, re-joins primary + co-owners with " / " in order.
 */
export function documentPrimaryOwnerJoinedName(input: {
  client: { name: string } | null;
  unitClients?: OwnerLink[] | null;
}): string {
  const links = input.unitClients ?? [];
  const primaryLink = links.find((link) => link.role === "PRIMARY");
  const primaryClient = primaryLink?.client ?? input.client;
  if (!primaryClient?.name?.trim()) return "—";

  const coOwnerNames = links
    .filter((link) => link.role === "CO_OWNER")
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((link) => link.client.name.trim())
    .filter(Boolean);

  if (coOwnerNames.length === 0) {
    return primaryClient.name.trim();
  }

  const { primary, coOwners: namesEmbeddedInPrimary } = splitOwnerNames(
    primaryClient.name
  );
  if (namesEmbeddedInPrimary.length > 0) {
    return primaryClient.name.trim();
  }

  return [primary, ...coOwnerNames].filter(Boolean).join(" / ");
}