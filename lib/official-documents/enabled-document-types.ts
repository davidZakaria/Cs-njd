import type { OfficialDocumentType } from "@prisma/client";

/**
 * Official document types available for new drafts / generation from the unit panel.
 * Re-enable a type by adding its enum value to this list.
 */
export const ENABLED_OFFICIAL_DOCUMENT_TYPES = [
  "HANDOVER_RECORD",
  "GRACE_PERIOD_ANNEX",
] as const satisfies readonly OfficialDocumentType[];

export type EnabledOfficialDocumentType =
  (typeof ENABLED_OFFICIAL_DOCUMENT_TYPES)[number];

export const DEFAULT_OFFICIAL_DOCUMENT_TYPE: EnabledOfficialDocumentType =
  ENABLED_OFFICIAL_DOCUMENT_TYPES[0];

export function isOfficialDocumentTypeEnabled(
  documentType: OfficialDocumentType
): documentType is EnabledOfficialDocumentType {
  return (ENABLED_OFFICIAL_DOCUMENT_TYPES as readonly OfficialDocumentType[]).includes(
    documentType
  );
}

export const OFFICIAL_DOCUMENT_TYPE_NOT_ENABLED_ERROR =
  "Official document type is not enabled";

/** Returns an action error message when a new draft may not be created for this type. */
export function officialDocumentTypeCreateRejection(
  documentType: OfficialDocumentType
): string | null {
  return isOfficialDocumentTypeEnabled(documentType)
    ? null
    : OFFICIAL_DOCUMENT_TYPE_NOT_ENABLED_ERROR;
}