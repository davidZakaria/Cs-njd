/**
 * Renders real draft vs final handover PDFs (fake fixture fields) and saves
 * page-1 PNGs via pdftoppm for PR evidence.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { buildOfficialHandoverDraftBody } from "@/lib/official-documents/handover/build-body";
import {
  closeHandoverPdfBrowser,
  renderOfficialHandoverRecordPdf,
} from "@/lib/official-documents/handover/render-pdf";
import type { HandoverFieldValues } from "@/lib/print/handover-templates/types";

const ARTIFACTS = "/opt/cursor/artifacts";
const baseFields: HandoverFieldValues = {
  clientName: "Demo Owner",
  nationality: "مصري",
  nationalId: "29001010000001",
  address: "Sample Street",
  phone1: "+201000000001",
  phone2: "—",
  email: "owner@example.test",
  unitNumber: "762",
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

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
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
  await closeHandoverPdfBrowser();

  const draftPdfPath = path.join(ARTIFACTS, "issue-final-rendered-draft.pdf");
  const finalPdfPath = path.join(ARTIFACTS, "issue-final-rendered-final.pdf");
  fs.writeFileSync(draftPdfPath, draftPdf);
  fs.writeFileSync(finalPdfPath, finalPdf);

  for (const [kind, pdfPath] of [
    ["draft", draftPdfPath],
    ["final", finalPdfPath],
  ] as const) {
    const outPrefix = path.join(ARTIFACTS, `issue-final-pdf-page1-${kind}`);
    execFileSync("pdftoppm", ["-f", "1", "-l", "1", "-png", "-r", "150", pdfPath, outPrefix], {
      stdio: "inherit",
    });
    const generated = `${outPrefix}-1.png`;
    const dest = path.join(ARTIFACTS, `issue-final-pdf-page1-${kind}.png`);
    if (fs.existsSync(generated)) {
      fs.renameSync(generated, dest);
    }
  }

  console.log("Wrote rendered draft/final PDF page-1 PNGs to", ARTIFACTS);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});