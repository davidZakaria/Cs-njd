import type { ArchiveFileKind } from "@prisma/client";

/** Fixed display order for archive document multi-select (AR labels in messages). */
export const ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED: ArchiveFileKind[] = [
  "PRELIMINARY_CONTRACT",
  "FINAL_CONTRACT",
  "CONTRACT_ANNEX",
  "HANDOVER_RECORD",
  "FINISHING_CONTRACT",
  "FINISHING_SPECIFICATIONS",
  "ENGINEERING_MODIFICATION",
  "POWER_OF_ATTORNEY",
  "RECEIPT",
];

/** Pre-checklist archive file kinds still stored on legacy requests. */
export const ARCHIVE_FILE_KIND_LEGACY_ORDERED: ArchiveFileKind[] = [
  "CONTRACT",
  "ANNEX",
  "NATIONAL_ID",
  "RECEIPT",
  "OTHER",
];

export function isArchiveRequestType(
  type: string
): type is "ARCHIVE_CHECK" | "ARCHIVE_FILE_REQUEST" {
  return type === "ARCHIVE_CHECK" || type === "ARCHIVE_FILE_REQUEST";
}

export function sortArchiveDocumentKinds(
  kinds: ArchiveFileKind[]
): ArchiveFileKind[] {
  const order = new Map(
    [...ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED, ...ARCHIVE_FILE_KIND_LEGACY_ORDERED].map(
      (k, i) => [k, i]
    )
  );
  return [...kinds].sort(
    (a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99)
  );
}