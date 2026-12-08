import type { ArchiveFileKind } from "@prisma/client";

import type { UnitDocumentKind } from "@/lib/uploads/unit-document-constants";

export function archiveFileKindToUnitDocumentKind(
  kind: ArchiveFileKind
): UnitDocumentKind | null {
  switch (kind) {
    case "FINAL_CONTRACT":
      return "signedContract";
    case "CONTRACT_ANNEX":
      return "extensionAnnex";
    case "FINISHING_CONTRACT":
      return "finishingContract";
    case "PRELIMINARY_CONTRACT":
    case "HANDOVER_RECORD":
    case "FINISHING_SPECIFICATIONS":
    case "ENGINEERING_MODIFICATION":
    case "POWER_OF_ATTORNEY":
    case "RECEIPT":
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
    case "FINAL_CONTRACT":
      return `/api/units/${input.unitId}/signed-contract`;
    case "CONTRACT_ANNEX":
      return `/api/units/${input.unitId}/extension-annex`;
    case "FINISHING_CONTRACT":
      return `/api/units/${input.unitId}/finishing-contract`;
    case "PRELIMINARY_CONTRACT":
    case "HANDOVER_RECORD":
    case "FINISHING_SPECIFICATIONS":
    case "ENGINEERING_MODIFICATION":
    case "POWER_OF_ATTORNEY":
    case "RECEIPT":
      return `/api/unit-requests/${input.requestId}/attachments/${input.attachmentId ?? ""}`;
  }
}

export function unitProfileTabForArchiveFileKind(kind: ArchiveFileKind): string {
  if (kind === "POWER_OF_ATTORNEY") return "client";
  if (
    kind === "RECEIPT" ||
    kind === "ENGINEERING_MODIFICATION" ||
    kind === "HANDOVER_RECORD" ||
    kind === "PRELIMINARY_CONTRACT"
  ) {
    return "legal";
  }
  return "legal";
}