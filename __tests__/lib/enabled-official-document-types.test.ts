import { describe, expect, it } from "vitest";
import { OfficialDocumentType } from "@prisma/client";

import {
  DEFAULT_OFFICIAL_DOCUMENT_TYPE,
  ENABLED_OFFICIAL_DOCUMENT_TYPES,
  isOfficialDocumentTypeEnabled,
  OFFICIAL_DOCUMENT_TYPE_NOT_ENABLED_ERROR,
  officialDocumentTypeCreateRejection,
} from "@/lib/official-documents/enabled-document-types";

describe("enabled official document types", () => {
  it("enables handover and grace period annex for new drafts", () => {
    expect(ENABLED_OFFICIAL_DOCUMENT_TYPES).toEqual([
      "HANDOVER_RECORD",
      "GRACE_PERIOD_ANNEX",
    ]);
    expect(DEFAULT_OFFICIAL_DOCUMENT_TYPE).toBe("HANDOVER_RECORD");
  });

  it("classifies known enum values", () => {
    expect(isOfficialDocumentTypeEnabled("HANDOVER_RECORD")).toBe(true);
    expect(isOfficialDocumentTypeEnabled("GRACE_PERIOD_ANNEX")).toBe(true);
    expect(isOfficialDocumentTypeEnabled("CONTRACT_AMENDMENT")).toBe(false);
    expect(isOfficialDocumentTypeEnabled("FINISHING_CONTRACT_SUMMARY")).toBe(false);
    expect(isOfficialDocumentTypeEnabled("UNIT_SWAP_ADDENDUM")).toBe(false);
  });

  it("exposes a stable server-side rejection message", () => {
    expect(OFFICIAL_DOCUMENT_TYPE_NOT_ENABLED_ERROR).toMatch(/not enabled/i);
  });
});

describe("officialDocumentTypeCreateRejection", () => {
  it("rejects new drafts for disabled document types", () => {
    expect(
      officialDocumentTypeCreateRejection(OfficialDocumentType.CONTRACT_AMENDMENT)
    ).toBe(OFFICIAL_DOCUMENT_TYPE_NOT_ENABLED_ERROR);
    expect(
      officialDocumentTypeCreateRejection(OfficialDocumentType.GRACE_PERIOD_ANNEX)
    ).toBeNull();
    expect(
      officialDocumentTypeCreateRejection(OfficialDocumentType.HANDOVER_RECORD)
    ).toBeNull();
  });
});