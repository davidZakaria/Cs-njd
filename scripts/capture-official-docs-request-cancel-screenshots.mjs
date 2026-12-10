/**
 * Fake-data UI evidence: official documents bound request card with Cancel/Delete (en + ar)
 * and delete confirmation dialog. Uses production copy from messages/*.json only.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ARTIFACTS = "/opt/cursor/artifacts";
fs.mkdirSync(ARTIFACTS, { recursive: true });

const en = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "messages/en.json"), "utf8")
);
const ar = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "messages/ar.json"), "utf8")
);

function t(locale, key) {
  const parts = key.split(".");
  let node = locale === "ar" ? ar : en;
  for (const part of parts) node = node[part];
  return node;
}

function panelHtml(locale, { showDialog = false }) {
  const rtl = locale === "ar";
  const requestType = t(locale, "enums.unitRequestType.HANDOVER_APPOINTMENT");
  const status = t(locale, "enums.unitRequestStatus.PENDING");
  const draftTitle =
    locale === "ar" ? "مسودة محضر استلام — FAKE-101" : "Handover record draft — FAKE-101";
  const draftType = t(locale, "enums.officialDocumentType.HANDOVER_RECORD");
  const ownerLine =
    locale === "ar" ? "أحمد سمير مثال · FAKE-101" : "Sample Owner One · FAKE-101";

  const cancel = t(locale, "requests.detail.cancel");
  const del = t(locale, "requests.detail.delete");
  const deleteTitle = t(locale, "requests.detail.deleteConfirmTitle");
  const deleteBody = t(locale, "requests.detail.deleteConfirmBody");
  const deleteReasonLabel = t(locale, "requests.detail.deleteReasonLabel");
  const deleteReasonPlaceholder = t(locale, "requests.detail.deleteReasonPlaceholder");
  const cancelEdit = t(locale, "requests.detail.cancelEdit");
  const deleteConfirm = t(locale, "requests.detail.deleteConfirmButton");
  const textDraftsTitle = t(locale, "officialDocuments.textDraftsTitle");
  const panelTitle = t(locale, "officialDocuments.panelTitle");

  const outlineBtn =
    "inline-flex h-8 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium shadow-xs";
  const dangerBtn =
    "inline-flex h-8 items-center justify-center rounded-lg border border-transparent bg-red-600 px-3 text-sm font-medium text-white shadow-xs";

  const dialogOverlay = showDialog
    ? `<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
  <div class="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl ${rtl ? "text-right" : ""}" dir="${rtl ? "rtl" : "ltr"}">
    <h3 class="text-lg font-semibold">${deleteTitle}</h3>
    <p class="mt-2 text-sm text-slate-600">${deleteBody}</p>
    <label class="mt-4 block text-sm font-medium">${deleteReasonLabel}</label>
    <textarea class="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" rows="3" placeholder="${deleteReasonPlaceholder}"></textarea>
    <div class="mt-4 flex flex-wrap gap-2 ${rtl ? "flex-row-reverse" : ""}">
      <button type="button" class="${outlineBtn}">${cancelEdit}</button>
      <button type="button" class="${dangerBtn}">${deleteConfirm}</button>
    </div>
  </div>
</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="${locale}" dir="${rtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; background: #f1f5f9; padding: 1.5rem; }
  </style>
</head>
<body class="${rtl ? "text-right" : ""}">
  <div class="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <h2 class="text-lg font-semibold">${panelTitle}</h2>
    <p class="mt-1 text-sm text-slate-500">${ownerLine}</p>
    <h3 class="mb-2 mt-4 text-sm font-medium">${textDraftsTitle}</h3>
    <div class="overflow-hidden rounded-lg border border-slate-200">
      <div class="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 p-3 ${rtl ? "flex-row-reverse" : ""}">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2 ${rtl ? "flex-row-reverse" : ""}">
            <p class="text-sm font-medium">${requestType}</p>
            <span class="rounded-md border border-slate-300 px-2 py-0.5 text-xs">${status}</span>
          </div>
          <p class="text-xs text-slate-500">${requestType} · Dec 10, 2026 · Handover scheduling</p>
        </div>
        <div class="flex flex-wrap gap-2 ${rtl ? "flex-row-reverse" : ""}">
          <button type="button" class="${outlineBtn}">${cancel}</button>
          <button type="button" class="${dangerBtn}">${del}</button>
        </div>
      </div>
      <ul class="divide-y divide-slate-200">
        <li class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm ${rtl ? "flex-row-reverse" : ""}">
          <div>
            <p class="font-medium">${draftTitle}</p>
            <p class="text-xs text-slate-500">${draftType} · ar · 2 versions · Legal User</p>
          </div>
          <button type="button" class="${outlineBtn}">${t(locale, "officialDocuments.reopenDraft")}</button>
        </li>
      </ul>
    </div>
  </div>
  ${dialogOverlay}
</body>
</html>`;
}

async function shot(page, html, filename) {
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.screenshot({
    path: path.join(ARTIFACTS, filename),
    fullPage: true,
  });
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

await shot(page, panelHtml("en", { showDialog: false }), "official-docs-request-card-en.png");
await shot(page, panelHtml("ar", { showDialog: false }), "official-docs-request-card-ar.png");
await shot(page, panelHtml("en", { showDialog: true }), "official-docs-delete-dialog-en.png");
await shot(page, panelHtml("ar", { showDialog: true }), "official-docs-delete-dialog-ar.png");

await browser.close();

console.log("Saved screenshots to", ARTIFACTS);