/**
 * Renders fake unit header fixtures (EN + AR) showing primary owner and co-owner.
 * Output: /opt/cursor/artifacts/co-owner-split-*.png
 */
import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const OUT_DIR = "/opt/cursor/artifacts";
fs.mkdirSync(OUT_DIR, { recursive: true });

function fixtureHtml(locale, labels, primary, coOwner, unitCode) {
  const dir = locale === "ar" ? "rtl" : "ltr";
  const lang = locale === "ar" ? "ar" : "en";
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; max-width: 720px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; }
    .value { font-size: 15px; font-weight: 600; margin-top: 4px; }
    h2 { margin: 0; font-size: 18px; }
    .unit { color: #64748b; font-size: 13px; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="card" data-testid="co-owner-split-fixture">
    <h2>${labels.owners}</h2>
    <p class="unit">${labels.unit}: ${unitCode}</p>
    <div class="grid">
      <div>
        <div class="label">${labels.primary}</div>
        <div class="value">${primary}</div>
      </div>
      <div>
        <div class="label">${labels.coOwner}</div>
        <div class="value">${coOwner}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const scenarios = [
  {
    file: "co-owner-split-unit-en",
    locale: "en",
    labels: {
      owners: "Owners",
      primary: "Primary",
      coOwner: "Co-Owner",
      unit: "Unit",
    },
    primary: "Joseph Shenouda Saleeb",
    coOwner: "Mariam Maher Wadie Yeni",
    unitCode: "GREEN-762",
  },
  {
    file: "co-owner-split-unit-ar",
    locale: "ar",
    labels: {
      owners: "الملاك",
      primary: "المالك الأساسي",
      coOwner: "شريك الملكية",
      unit: "الوحدة",
    },
    primary: "جوزيف شنوده صليب نصر الله",
    coOwner: "مريم ماهر وديع يني",
    unitCode: "GREEN-762",
  },
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 400 } });

  for (const s of scenarios) {
    const html = fixtureHtml(
      s.locale,
      s.labels,
      s.primary,
      s.coOwner,
      s.unitCode
    );
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await page.screenshot({
      path: path.join(OUT_DIR, `${s.file}.png`),
      fullPage: true,
    });
    console.log(`Saved ${s.file}.png`);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});