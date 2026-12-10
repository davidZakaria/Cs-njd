/**
 * PR screenshots: draft vs final generated-document rows (en + ar)
 * and first page of final PDF rendered via pdftoppm (no watermark).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ARTIFACTS = "/opt/cursor/artifacts";
fs.mkdirSync(ARTIFACTS, { recursive: true });

const FINAL_SOURCE = path.join(
  process.cwd(),
  "docs/official-documents-samples/handover-masters/green-avenue.pdf"
);
const FALLBACK_SOURCE = path.join(
  process.cwd(),
  "docs/official-documents-samples/handover-record-ar.pdf"
);
const FINAL_PDF = path.join(ARTIFACTS, "issue-final-sample-no-watermark.pdf");

function ensureFinalPdf() {
  const src = fs.existsSync(FINAL_SOURCE) ? FINAL_SOURCE : FALLBACK_SOURCE;
  fs.copyFileSync(src, FINAL_PDF);
}

function button(className, label) {
  return `<button type="button" class="${className}">${label}</button>`;
}

function panelHtml(locale) {
  const rtl = locale === "ar";
  const t = rtl
    ? {
        title: "مسودات المستندات الرسمية",
        draftName: "محضر التسليم — 762",
        draftSub: "محضر استلام · v1 (ar) · Legal Demo",
        finalName: "محضر التسليم — 762",
        finalSub: "محضر استلام · v1 (ar) · Legal Demo",
        issued: "أُصدر بواسطة Mgmt Demo في 10 Dec 2026, 14:30",
        draftBadge: "مسودة (علامة مائية)",
        finalBadge: "نهائي",
        issueFinal: "إصدار النسخة النهائية",
        preview: "معاينة",
        print: "طباعة",
        download: "تحميل PDF",
      }
    : {
        title: "Official document drafts",
        draftName: "Handover Record — 762",
        draftSub: "Handover record · v1 (ar) · Legal Demo",
        finalName: "Handover Record — 762",
        finalSub: "Handover record · v1 (ar) · Legal Demo",
        issued: "Issued by Mgmt Demo on 10 Dec 2026, 14:30",
        draftBadge: "Draft (watermarked)",
        finalBadge: "Final",
        issueFinal: "Issue final version",
        preview: "Preview",
        print: "Print",
        download: "Download PDF",
      };

  const secondary =
    "inline-flex h-7 items-center justify-center rounded-lg border border-transparent bg-secondary px-2.5 text-[0.8rem] font-medium text-secondary-foreground shadow-xs";
  const outline =
    "inline-flex h-7 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-[0.8rem] font-medium shadow-xs";
  const primary =
    "inline-flex h-7 items-center justify-center rounded-lg border border-transparent bg-indigo-600 px-2.5 text-[0.8rem] font-medium text-white shadow-xs";
  const draftBadge =
    "inline-flex items-center rounded-md border border-slate-300 px-2 py-0.5 text-xs";
  const finalBadge =
    "inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium";

  return `<!DOCTYPE html>
<html lang="${locale}" dir="${rtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; background: #f8fafc; padding: 2rem; }
    .panel { max-width: 56rem; margin: 0 auto; background: white; border-radius: 0.75rem; border: 1px solid #e2e8f0; padding: 1rem; }
  </style>
</head>
<body>
  <div class="panel">
    <h2 class="text-base font-semibold mb-3">${t.title}</h2>
    <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200/80">
      <li class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm ${rtl ? "flex-row-reverse" : ""}" data-row="draft">
        <div class="${rtl ? "text-right" : ""}">
          <p class="font-medium">${t.draftName}</p>
          <p class="text-xs text-slate-500">${t.draftSub}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 ${rtl ? "flex-row-reverse" : ""}">
          <span class="${draftBadge}">${t.draftBadge}</span>
          ${button(outline, t.issueFinal)}
          ${button(secondary, t.preview)}
          ${button(secondary, t.print)}
          ${button(primary, t.download)}
        </div>
      </li>
      <li class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm ${rtl ? "flex-row-reverse" : ""}" data-row="final">
        <div class="${rtl ? "text-right" : ""}">
          <p class="font-medium">${t.finalName}</p>
          <p class="text-xs text-slate-500">${t.finalSub}</p>
          <p class="text-xs text-slate-500">${t.issued}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 ${rtl ? "flex-row-reverse" : ""}">
          <span class="${finalBadge}">${t.finalBadge}</span>
          ${button(secondary, t.preview)}
          ${button(secondary, t.print)}
          ${button(primary, t.download)}
        </div>
      </li>
    </ul>
  </div>
</body>
</html>`;
}

async function captureRowScreenshots() {
  const browser = await chromium.launch({ headless: true });
  for (const locale of ["en", "ar"]) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 520 } });
    await page.setContent(panelHtml(locale), { waitUntil: "networkidle" });
    await page.screenshot({
      path: path.join(ARTIFACTS, `issue-final-rows-${locale}.png`),
      fullPage: true,
    });
    await page.close();
  }
  await browser.close();
}

function captureFinalPdfFirstPage() {
  ensureFinalPdf();
  const outPrefix = path.join(ARTIFACTS, "issue-final-pdf-page1");
  execFileSync("pdftoppm", ["-f", "1", "-l", "1", "-png", FINAL_PDF, outPrefix], {
    stdio: "inherit",
  });
  const generated = `${outPrefix}-1.png`;
  const dest = path.join(ARTIFACTS, "issue-final-pdf-page1-no-watermark.png");
  if (fs.existsSync(generated)) fs.renameSync(generated, dest);
}

async function main() {
  await captureRowScreenshots();
  captureFinalPdfFirstPage();
  console.log("Saved issue-final screenshots to", ARTIFACTS);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});