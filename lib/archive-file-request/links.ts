import type { ArchiveFileKind } from "@prisma/client";

import type { UnitDocumentKind } from "@/lib/uploads/unit-document-constants";

export function archiveFileKindToUnitDocumentKind(
  kind: ArchiveFileKind
): UnitDocumentKind | "nationalId" | null {
  switch (kind) {
    case "CONTRACT":
    case "FINAL_CONTRACT":
      return "signedContract";
    case "ANNEX":
    case "CONTRACT_ANNEX":
      return "extensionAnnex";
    case "FINISHING_CONTRACT":
      return "finishingContract";
    case "NATIONAL_ID":
      return "nationalId";
    case "RECEIPT":
    case "OTHER":
    case "PRELIMINARY_CONTRACT":
    case "HANDOVER_RECORD":
    case "FINISHING_SPECIFICATIONS":
    case "ENGINEERING_MODIFICATION":
    case "POWER_OF_ATTORNEY":
      return null;
    default:
      return null;
  }
}

export function fulfillmentLinkForArchiveFileItem(input: {
  unitId: string;
  requestId: string;
  fileKind: ArchiveFileKind;
  attachmentId?: string | null;
}): string {
  switch (input.fileKind) {
    case "CONTRACT":
    case "FINAL_CONTRACT":
      return `/api/units/${input.unitId}/signed-contract`;
    case "ANNEX":
    case "CONTRACT_ANNEX":
      return `/api/units/${input.unitId}/extension-annex`;
    case "FINISHING_CONTRACT":
      return `/api/units/${input.unitId}/finishing-contract`;
    case "NATIONAL_ID":
      return `/api/units/${input.unitId}/national-id`;
    case "RECEIPT":
    case "OTHER":
    case "PRELIMINARY_CONTRACT":
    case "HANDOVER_RECORD":
    case "FINISHING_SPECIFICATIONS":
    case "ENGINEERING_MODIFICATION":
    case "POWER_OF_ATTORNEY":
      return `/api/unit-requests/${input.requestId}/attachments/${input.attachmentId ?? ""}`;
  }
}

export function unitProfileTabForArchiveFileKind(kind: ArchiveFileKind): string {
  if (kind === "NATIONAL_ID" || kind === "POWER_OF_ATTORNEY") return "client";
  if (kind === "RECEIPT" || kind === "OTHER") return "legal";
  return "legal";
}