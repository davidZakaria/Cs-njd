/**
 * Capture EN/AR screenshots of the unit official documents document-type dropdown.
 * Requires: seeded DB, dev server on BASE_URL, playwright browsers.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

import { authenticator } from "otplib";
import { chromium } from "playwright";

const TOTP_SECRET = "JBSWY3DPEHPK3PXP";

const BASE =
  process.env.CAPTURE_BASE_URL?.trim() ||
  process.env.AUTH_URL?.trim() ||
  "http://localhost:3000";
const UNIT_ID = process.env.OFFICIAL_DOC_DROPDOWN_UNIT_ID?.trim();
const ARTIFACT_DIR =
  process.env.CAPTURE_ARTIFACT_DIR?.trim() || "/opt/cursor/artifacts";

if (!UNIT_ID) {
  console.error("Set OFFICIAL_DOC_DROPDOWN_UNIT_ID (from seed-official-document-dropdown-demo.ts).");
  process.exit(1);
}

const EMAIL = process.env.SUPER_ADMIN_EMAIL?.trim() || "admin@example.test";
const PASSWORD = process.env.SUPER_ADMIN_PASSWORD?.trim() || "TestPassword1234!";

async function login(page: import("playwright").Page) {
  await page.goto(`${BASE}/en/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(EMAIL);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(
    /\/en\/(setup-2fa|verify-2fa|dashboard|units)/,
    { timeout: 60_000 }
  );
  if (page.url().includes("verify-2fa")) {
    const code = authenticator.generate(TOTP_SECRET);
    const tokenInput = page.locator("#token");
    await tokenInput.fill("");
    await tokenInput.pressSequentially(code, { delay: 30 });
    await Promise.all([
      page.waitForURL(/\/en\/(dashboard|units)/, { timeout: 60_000 }),
      page.getByRole("button", { name: /continue/i }).click(),
    ]);
  }
}

async function captureLocale(locale: "en" | "ar") {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await login(page);
  await page.goto(`${BASE}/${locale}/units/${UNIT_ID}`, {
    waitUntil: "domcontentloaded",
  });

  const docTypeLabel = locale === "ar" ? /نوع المستند/ : /Document type/;
  await page.getByText(docTypeLabel).scrollIntoViewIfNeeded();
  const panel = page.getByText(docTypeLabel).locator("..");
  await panel.getByRole("combobox").first().click();
  const listbox = page.getByRole("listbox");
  await listbox.waitFor({ state: "visible", timeout: 10_000 });

  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const filename = `official-document-type-dropdown-${locale}.png`;
  const outPath = path.join(ARTIFACT_DIR, filename);
  await listbox.screenshot({ path: outPath });
  console.log(outPath);
  await browser.close();
}

async function main() {
  await captureLocale("en");
  await captureLocale("ar");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});