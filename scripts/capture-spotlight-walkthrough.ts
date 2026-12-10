/**
 * Spotlight search screenshots (fake seeded data only).
 * Requires dev server and local DB. Saves to /opt/cursor/artifacts
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";
import { authenticator } from "otplib";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/spotlight-walkthrough";
const TEST_PASSWORD = "TestPassword1234!";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";
const CS_EMAIL = "demo-cs@test.local";

async function login(page: Page, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(CS_EMAIL);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(
    /\/(en|ar)\/(setup-2fa|verify-2fa|dashboard|units|cases|notifications|executive)/,
    { timeout: 90_000 }
  );
  if (page.url().includes("verify-2fa")) {
    const code = authenticator.generate(TOTP_SECRET);
    await page.locator("#token").pressSequentially(code, { delay: 30 });
    await Promise.all([
      page.waitForURL(
        /\/(en|ar)\/(dashboard|units|cases|notifications|executive)/,
        { timeout: 90_000 }
      ),
      page.getByRole("button", { name: /continue|متابعة/i }).click(),
    ]);
  }
}

async function openSpotlight(page: Page) {
  const shortcut = process.platform === "darwin" ? "Meta+KeyK" : "Control+KeyK";
  await page.keyboard.press(shortcut);
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 15_000 });
}

async function seedRecent(page: Page, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/units`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: /RECENT-01/i }).first();
  await link.click();
  await page.waitForURL(/\/units\//, { timeout: 60_000 });
}

async function main() {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  {
    const context = await browser.newContext({
      locale: "en-GB",
      viewport: { width: 1400, height: 900 },
    });
    const page = await context.newPage();
    await login(page, "en");
    await seedRecent(page, "en");
    await page.goto(`${BASE_URL}/en/units`, { waitUntil: "domcontentloaded" });
    await openSpotlight(page);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "a-recently-viewed-en.png"),
      fullPage: false,
    });
    await page.getByPlaceholder(/Search unit code/i).fill("9000333");
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "c-phone-masked-en.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "e-search-button-en.png"),
      clip: { x: 900, y: 0, width: 500, height: 120 },
    });
    await context.close();
  }

  {
    const context = await browser.newContext({
      locale: "ar-EG",
      viewport: { width: 1400, height: 900 },
    });
    await context.addInitScript(() => {
      document.documentElement.setAttribute("dir", "rtl");
      document.documentElement.setAttribute("lang", "ar");
    });
    const page = await context.newPage();
    await login(page, "ar");
    await seedRecent(page, "ar");
    await page.goto(`${BASE_URL}/ar/units`, { waitUntil: "domcontentloaded" });
    await openSpotlight(page);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "a-recently-viewed-ar.png"),
      fullPage: false,
    });
    await page.getByPlaceholder(/ابحث برقم الوحدة/).fill("احمد");
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "b-arabic-name-ar.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    await openSpotlight(page);
    await page.getByPlaceholder(/ابحث برقم الوحدة/).fill("Fake Co Owner Zed");
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "d-co-owner-ar.png"),
      fullPage: false,
    });
    await context.close();
  }

  await browser.close();
  console.log(`Spotlight screenshots saved under ${ARTIFACT_ROOT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});