/**
 * PR screenshots: generated document row (Preview / Print / Download) in en + ar,
 * and inline PDF preview (fake watermarked handover via local HTTP + pdf.js).
 */
import { execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ARTIFACTS = "/opt/cursor/artifacts";
fs.mkdirSync(ARTIFACTS, { recursive: true });

const WATERMARKED_SOURCE = path.join(
  process.cwd(),
  "docs/official-documents-samples/handover-masters/green-avenue.pdf"
);
const FALLBACK_SOURCE = path.join(
  process.cwd(),
  "docs/official-documents-samples/handover-record-ar.pdf"
);
const PREVIEW_PDF = path.join(ARTIFACTS, "generated-document-preview-sample.pdf");

function ensureWatermarkedPdf() {
  const src = fs.existsSync(WATERMARKED_SOURCE)
    ? WATERMARKED_SOURCE
    : FALLBACK_SOURCE;
  fs.copyFileSync(src, PREVIEW_PDF);
}

const ROW = {
  title: "Handover Record — 762",
  subtitleEn: "Handover record · v1 (ar) · David Sami",
  subtitleAr: "محضر استلام · v1 (ar) · David Sami",
  draftEn: "Draft (watermarked)",
  draftAr: "مسودة (علامة مائية)",
};

function button(className, label) {
  return `<button type="button" class="${className}">${label}</button>`;
}

function rowHtml(locale) {
  const rtl = locale === "ar";
  const t = {
    preview: rtl ? "معاينة" : "Preview",
    print: rtl ? "طباعة" : "Print",
    download: rtl ? "تحميل PDF" : "Download PDF",
    subtitle: rtl ? ROW.subtitleAr : ROW.subtitleEn,
    draft: rtl ? ROW.draftAr : ROW.draftEn,
  };
  const secondary =
    "inline-flex h-7 items-center justify-center rounded-lg border border-transparent bg-secondary px-2.5 text-[0.8rem] font-medium text-secondary-foreground shadow-xs";
  const primary =
    "inline-flex h-7 items-center justify-center rounded-lg border border-transparent bg-indigo-600 px-2.5 text-[0.8rem] font-medium text-white shadow-xs";

  return `<!DOCTYPE html>
<html lang="${locale}" dir="${rtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; background: #f8fafc; padding: 2rem; }
    .panel { max-width: 52rem; margin: 0 auto; background: white; border-radius: 0.75rem; border: 1px solid #e2e8f0; padding: 1rem; }
  </style>
</head>
<body>
  <div class="panel">
    <h2 class="text-base font-semibold mb-3">${rtl ? "مسودات المستندات الرسمية" : "Official document drafts"}</h2>
    <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200/80">
      <li class="flex flex-wrap items-center justify-between gap-2 p-3 text-sm ${rtl ? "flex-row-reverse" : ""}">
        <div class="${rtl ? "text-right" : ""}">
          <p class="font-medium">${ROW.title}</p>
          <p class="text-xs text-slate-500">${t.subtitle}</p>
        </div>
        <div class="flex items-center gap-2 ${rtl ? "flex-row-reverse" : ""}">
          <span class="inline-flex items-center rounded-md border border-slate-300 px-2 py-0.5 text-xs">${t.draft}</span>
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

function startInlinePdfServer(pdfBytes) {
  const inlinePath =
    "/api/units/demo-unit-762/generated-documents/demo-doc-762";

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (url.pathname === inlinePath) {
      const disposition =
        url.searchParams.get("disposition") === "inline"
          ? "inline"
          : "attachment";
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="Handover-Record-762.pdf"`,
        "Cache-Control": "private, no-store",
      });
      res.end(pdfBytes);
      return;
    }

    if (url.pathname === "/preview-tab.html") {
      const inlineUrl = `${inlinePath}?disposition=inline`;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(buildPdfJsPreviewHtml(inlineUrl));
      return;
    }

    if (url.pathname === "/preview-pdftoppm.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(buildPdftoppmPreviewHtml());
      return;
    }

    if (url.pathname === "/preview-page1.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(fs.readFileSync(path.join(ARTIFACTS, "preview-page1-raster.png")));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        inlineUrl: `http://127.0.0.1:${port}${inlinePath}?disposition=inline`,
        previewTabUrl: `http://127.0.0.1:${port}/preview-tab.html`,
        pdftoppmPreviewUrl: `http://127.0.0.1:${port}/preview-pdftoppm.html`,
      });
    });
  });
}

function buildPdfJsPreviewHtml(inlinePdfUrl) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${ROW.title}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; font-family: system-ui, sans-serif; }
    .chrome { background: #323639; color: #f1f1f1; padding: 10px 14px; font-size: 13px; }
    .viewer { background: #525659; min-height: calc(100% - 40px); display: flex; justify-content: center; padding: 28px 16px; }
    canvas { background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,0.35); max-width: 100%; height: auto; }
    #status { font-size: 12px; opacity: 0.85; margin-top: 4px; }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
  <div class="chrome">
    <div>${ROW.title}</div>
    <div id="status">Loading preview…</div>
  </div>
  <div class="viewer"><canvas id="page"></canvas></div>
  <script>
    const pdfUrl = ${JSON.stringify(inlinePdfUrl)};
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    (async () => {
      const pdf = await pdfjsLib.getDocument(pdfUrl).promise;
      const page = await pdf.getPage(1);
      const scale = 1.35;
      const viewport = page.getViewport({ scale });
      const canvas = document.getElementById("page");
      const ctx = canvas.getContext("2d");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: ctx, viewport }).promise;
      document.getElementById("status").textContent = "Page 1 · inline disposition";
      document.body.setAttribute("data-pdf-rendered", "true");
    })().catch((err) => {
      document.getElementById("status").textContent = "Render failed: " + err;
      document.body.setAttribute("data-pdf-render-error", "true");
    });
  </script>
</body>
</html>`;
}

function buildPdftoppmPreviewHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${ROW.title}</title>
  <style>
    html, body { margin: 0; height: 100%; font-family: system-ui, sans-serif; }
    .chrome { background: #323639; color: #f1f1f1; padding: 10px 14px; font-size: 13px; }
    .viewer { background: #525659; min-height: calc(100% - 40px); display: flex; justify-content: center; padding: 28px 16px; }
    img { background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,0.35); max-width: min(100%, 920px); height: auto; }
  </style>
</head>
<body data-pdf-rendered="true">
  <div class="chrome">${ROW.title} · Page 1 (inline preview)</div>
  <div class="viewer"><img id="page" src="/preview-page1.png" alt="PDF page 1" /></div>
  <script>
    document.getElementById("page").addEventListener("load", () => {
      document.body.setAttribute("data-page-image-loaded", "true");
    });
  </script>
</body>
</html>`;
}

function rasterizePdfPageOne(pdfPath, pngPath) {
  const prefix = pngPath.replace(/\.png$/i, "");
  execFileSync(
    "pdftoppm",
    ["-png", "-f", "1", "-l", "1", "-singlefile", pdfPath, prefix],
    { stdio: "pipe" }
  );
}

async function waitForCanvasContent(page) {
  await page.waitForSelector('[data-pdf-rendered="true"]', { timeout: 45_000 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const { data } = ctx.getImageData(0, 0, Math.min(80, canvas.width), Math.min(80, canvas.height));
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 248 || data[i + 1] < 248 || data[i + 2] < 248) return true;
    }
    return false;
  }, { timeout: 45_000 });
}

async function shot(page, name) {
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("Saved", file);
}

async function capturePdftoppmPreview(browser, endpoints) {
  const rasterPath = path.join(ARTIFACTS, "preview-page1-raster.png");
  rasterizePdfPageOne(PREVIEW_PDF, rasterPath);
  const fallbackPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await fallbackPage.goto(endpoints.pdftoppmPreviewUrl, { waitUntil: "load" });
  await fallbackPage.waitForSelector('[data-page-image-loaded="true"]', {
    timeout: 15_000,
  });
  await shot(fallbackPage, "generated-document-preview-open");
  await fallbackPage.close();
}

async function capturePreviewScreenshot(browser, endpoints) {
  const previewPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  try {
    await previewPage.goto(endpoints.previewTabUrl, { waitUntil: "load", timeout: 30_000 });
    await waitForCanvasContent(previewPage);
    await shot(previewPage, "generated-document-preview-open");
  } catch (err) {
    console.warn("pdf.js inline preview capture failed; using pdftoppm fallback.", err);
    await capturePdftoppmPreview(browser, endpoints);
  } finally {
    await previewPage.close();
  }
}

async function main() {
  ensureWatermarkedPdf();
  const pdfBytes = fs.readFileSync(PREVIEW_PDF);
  const endpoints = await startInlinePdfServer(pdfBytes);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  for (const locale of ["en", "ar"]) {
    const htmlPath = path.join(ARTIFACTS, `generated-doc-row-${locale}.html`);
    fs.writeFileSync(htmlPath, rowHtml(locale));
    await page.goto(`file://${htmlPath}`);
    await shot(page, `generated-document-row-${locale}`);
  }

  await capturePreviewScreenshot(browser, endpoints);

  await browser.close();
  endpoints.server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});