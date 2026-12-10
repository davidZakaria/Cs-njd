import { describe, expect, it } from "vitest";

import { buildOfficialHandoverHtml } from "@/lib/official-documents/handover/html/build-handover-html";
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

describe("official document draft vs final watermark HTML", () => {
  it("includes مسودة watermark for drafts only", () => {
    const draftHtml = buildOfficialHandoverHtml({
      templateKey: "green-avenue",
      fields: baseFields,
      watermarkDraft: true,
      draftBody: "محتوى تجريبي للاختبار فقط",
    });
    const finalHtml = buildOfficialHandoverHtml({
      templateKey: "green-avenue",
      fields: baseFields,
      watermarkDraft: false,
      draftBody: "محتوى تجريبي للاختبار فقط",
    });

    expect(draftHtml).toContain('class="watermark"');
    expect(draftHtml).toContain("مسودة");
    expect(finalHtml).not.toContain('class="watermark"');
    expect(finalHtml).not.toContain("مسودة");
  });
});