import { describe, expect, it } from "vitest";

import {
  ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED,
  sortArchiveDocumentKinds,
} from "@/lib/archive-request/document-kinds";

describe("archive request document kinds", () => {
  it("keeps the mandated display order", () => {
    expect(ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED).toHaveLength(9);
    expect(ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED[0]).toBe("PRELIMINARY_CONTRACT");
    expect(ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED[8]).toBe("RECEIPT");
  });

  it("sorts selected kinds in catalog order", () => {
    expect(
      sortArchiveDocumentKinds(["RECEIPT", "PRELIMINARY_CONTRACT", "FINAL_CONTRACT"])
    ).toEqual(["PRELIMINARY_CONTRACT", "FINAL_CONTRACT", "RECEIPT"]);
  });
});