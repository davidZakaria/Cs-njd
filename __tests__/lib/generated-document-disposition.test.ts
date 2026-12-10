import { describe, expect, it } from "vitest";

import {
  generatedDocumentPdfPath,
  parseGeneratedDocumentDisposition,
} from "@/lib/official-documents/generated-document-disposition";

describe("generated document PDF disposition", () => {
  it("defaults to attachment for download links", () => {
    expect(parseGeneratedDocumentDisposition(new URLSearchParams())).toBe(
      "attachment"
    );
    expect(parseGeneratedDocumentDisposition(new URLSearchParams("foo=bar"))).toBe(
      "attachment"
    );
  });

  it("uses inline when requested", () => {
    expect(
      parseGeneratedDocumentDisposition(new URLSearchParams("disposition=inline"))
    ).toBe("inline");
  });

  it("builds paths for preview, print, and download", () => {
    expect(generatedDocumentPdfPath("u1", "d1", "attachment")).toBe(
      "/api/units/u1/generated-documents/d1"
    );
    expect(generatedDocumentPdfPath("u1", "d1", "inline")).toBe(
      "/api/units/u1/generated-documents/d1?disposition=inline"
    );
  });
});