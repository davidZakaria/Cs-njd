import { execFileSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { buildOfficialHandoverDraftBody } from "@/lib/official-documents/handover/build-body";
import { buildOfficialHandoverHtml } from "@/lib/official-documents/handover/html/build-handover-html";
import {
  HANDOVER_DRAFT_WATERMARK_PRINT_CSS,
  HANDOVER_PRINT_CSS,
} from "@/lib/official-documents/handover/html/styles";
import {
  closeHandoverPdfBrowser,
  renderOfficialHandoverRecordPdf,
} from "@/lib/official-documents/handover/render-pdf";
import { HANDOVER_DRAFT_WATERMARK_LABEL_AR } from "@/lib/official-documents/handover/watermark";
import { renderOfficialDocumentPdf } from "@/lib/official-documents/render-pdf";
import type { HandoverFieldValues } from "@/lib/print/handover-templates/types";

const baseFields: HandoverFieldValues = {
  clientName: "Demo Owner",
  nationality: "مصري",
  nationalId: "29001010000001",
  address: "Sample Street",
  phone1: "+201000000001",
  phone2: "—",
  email: "owner@example.test",
  unitNumber: "701",
  floor: "3",
  building: "B",
  area: "145",
  areaInWords: "145",
  handoverDate: "17/05/2026",
  contractDay: "30",
  contractMonth: "September",
  contractYear: "2025",
  issuedDayName: "Sunday",
  issuedDate: "17/05/2026",
  contractShortDate: "30/09/2025",
};

function pdfPageOneRawText(pdf: Uint8Array): string {
  return execFileSync("pdftotext", ["-f", "1", "-l", "1", "-", "-"], {
    encoding: "utf8",
    input: Buffer.from(pdf),
  });
}

/** pdftotext often splits rotated watermark glyphs across lines; strip bidi + whitespace before asserts. */
function normalizedPdfPageText(pdf: Uint8Array): string {
  return pdfPageOneRawText(pdf).replace(/[\u200e\u200f\u202a-\u202e\ufeff\s]/g, "");
}

function htmlHasWatermarkMarkup(html: string): boolean {
  return (
    html.includes('class="watermark"') ||
    html.includes(HANDOVER_DRAFT_WATERMARK_LABEL_AR) ||
    html.includes(HANDOVER_DRAFT_WATERMARK_PRINT_CSS.trim().slice(0, 12))
  );
}

describe("official document draft vs final watermark", () => {
  it("omits watermark div and watermark CSS for finals; keeps both for drafts (handover HTML)", () => {
    const draftBody = buildOfficialHandoverDraftBody({
      templateKey: "green-avenue-no-insurance",
      fields: baseFields,
    });

    const draftHtml = buildOfficialHandoverHtml({
      templateKey: "green-avenue-no-insurance",
      fields: baseFields,
      watermarkDraft: true,
      draftBody,
    });
    const finalHtml = buildOfficialHandoverHtml({
      templateKey: "green-avenue-no-insurance",
      fields: baseFields,
      watermarkDraft: false,
      draftBody,
    });

    expect(HANDOVER_PRINT_CSS).not.toContain(".watermark");
    expect(HANDOVER_DRAFT_WATERMARK_PRINT_CSS).toContain(".watermark");

    expect(draftHtml).toContain('class="watermark"');
    expect(draftHtml).toContain(HANDOVER_DRAFT_WATERMARK_LABEL_AR);
    expect(draftHtml).toContain(HANDOVER_DRAFT_WATERMARK_PRINT_CSS.trim().slice(0, 20));

    expect(htmlHasWatermarkMarkup(draftHtml)).toBe(true);
    expect(htmlHasWatermarkMarkup(finalHtml)).toBe(false);
  });

  it("generic pdf-lib renderer draws DRAFT/مسودة only when watermarkDraft is true", async () => {
    const body = "Fixture body for watermark policy test only.";
    const draftPdf = await renderOfficialDocumentPdf({
      title: "Test",
      bodyTemplate: body,
      fields: {},
      locale: "en",
      watermarkDraft: true,
      bodyIsFinal: true,
    });
    const finalPdf = await renderOfficialDocumentPdf({
      title: "Test",
      bodyTemplate: body,
      fields: {},
      locale: "en",
      watermarkDraft: false,
      bodyIsFinal: true,
    });
    const draftText = normalizedPdfPageText(draftPdf);
    const finalText = normalizedPdfPageText(finalPdf);
    expect(draftText).toContain("DRAFT");
    expect(finalText).not.toContain("DRAFT");
    expect(finalText).not.toContain("مسودة");
  });

  it(
    "handover Chromium PDF page 1 has watermark text on drafts only (fake fixture data)",
    async () => {
      const draftBody = buildOfficialHandoverDraftBody({
        templateKey: "green-avenue-no-insurance",
        fields: baseFields,
      });
      const draftPdf = await renderOfficialHandoverRecordPdf({
        templateKey: "green-avenue-no-insurance",
        fields: baseFields,
        watermarkDraft: true,
        draftBody,
      });
      const finalPdf = await renderOfficialHandoverRecordPdf({
        templateKey: "green-avenue-no-insurance",
        fields: baseFields,
        watermarkDraft: false,
        draftBody,
      });

      const draftPage = normalizedPdfPageText(draftPdf);
      const finalPage = normalizedPdfPageText(finalPdf);

      expect(draftPage).toContain("مسودة");
      expect(draftPage).not.toContain("DRAFT");
      expect(finalPage).not.toContain("مسودة");
      expect(finalPage).not.toContain("DRAFT");

      await closeHandoverPdfBrowser();
    },
    90_000
  );
});