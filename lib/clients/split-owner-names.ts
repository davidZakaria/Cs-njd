const OWNER_NAME_SEPARATORS = /\s*[\/\\／]\s*/;

/**
 * Split a combined owner name into a primary owner and co-owner(s).
 * Only splits on `/`, `\`, or fullwidth `／` (with optional surrounding spaces).
 */
export function splitOwnerNames(name: string): {
  primary: string;
  coOwners: string[];
} {
  const trimmed = name.trim();
  if (!trimmed) {
    return { primary: "", coOwners: [] };
  }

  if (!OWNER_NAME_SEPARATORS.test(trimmed)) {
    return { primary: trimmed, coOwners: [] };
  }

  const parts = trimmed
    .split(OWNER_NAME_SEPARATORS)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length <= 1) {
    return { primary: parts[0] ?? trimmed, coOwners: [] };
  }

  return {
    primary: parts[0]!,
    coOwners: parts.slice(1),
  };
}

/** True when `splitOwnerNames` would produce at least one co-owner. */
export function ownerNameHasCoOwnerSeparator(name: string): boolean {
  return splitOwnerNames(name).coOwners.length > 0;
}