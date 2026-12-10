/**
 * Spotlight search screenshots (fake seeded data only).
 * Requires dev server and local DB. Saves to /opt/cursor/artifacts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";
import { PrismaClient } from "@prisma/client";
import { authenticator } from "otplib";

import { SPOTLIGHT_RECENT_STORAGE_KEY } from "@/lib/spotlight/recently-viewed";

const prisma = new PrismaClient();

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/spotlight-walkthrough";
const TEST_PASSWORD = "TestPassword1234!";
const CS_EMAIL = "demo-cs@test.local";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";

async function login(page: Page, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(CS_EMAIL);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  const submit = page.locator('form button[type="submit"]');
  await submit.waitFor({ state: "visible" });
  await submit.click();
  await page.waitForURL(
    /\/(en|ar)\/(setup-2fa|verify-2fa|dashboard|units|cases|notifications|executive)/,
    { timeout: 90_000 }
  );
  if (page.url().includes("setup-2fa")) {
    throw new Error("Demo user needs 2FA setup — re-run seed-spotlight-walkthrough.ts");
  }
  if (page.url().includes("verify-2fa")) {
    const tokenInput = page.locator("#token");
    await tokenInput.waitFor({ state: "visible", timeout: 30_000 });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = authenticator.generate(TOTP_SECRET);
      await tokenInput.fill("");
      await tokenInput.pressSequentially(code, { delay: 40 });
      await page.getByRole("button", { name: /continue|متابعة/i }).click();
      try {
        await page.waitForURL(
          /\/(en|ar)\/(dashboard|units|cases|notifications|executive)/,
          { timeout: 20_000 }
        );
        return;
      } catch {
        await page.waitForTimeout(500);
      }
    }
    throw new Error("2FA verification failed after retries");
  }
}

async function openSpotlight(page: Page, locale: "en" | "ar") {
  const label = locale === "ar" ? /بحث/i : /search/i;
  const searchButton = page.getByRole("button", { name: label }).last();
  await searchButton.waitFor({ state: "visible", timeout: 15_000 });
  await searchButton.click();
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 15_000 });
}

async function searchSpotlight(page: Page, query: string, expectText: RegExp) {
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").first().fill(query);
  await dialog.getByText(expectText).first().waitFor({
    state: "visible",
    timeout: 15_000,
  });
}

async function seedRecentInStorage(page: Page) {
  const recentUnit = await prisma.unit.findFirst({
    where: { unitCode: "RECENT-01" },
    include: { project: true },
  });
  if (!recentUnit) {
    throw new Error("RECENT-01 missing — run seed-spotlight-walkthrough.ts");
  }
  await page.goto(`${BASE_URL}/en/dashboard`, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ({ key, entry }) => {
      window.localStorage.setItem(key, JSON.stringify([entry]));
    },
    {
      key: SPOTLIGHT_RECENT_STORAGE_KEY,
      entry: {
        unitId: recentUnit.id,
        unitCode: recentUnit.unitCode,
        projectName: recentUnit.project.name,
      },
    }
  );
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
    await seedRecentInStorage(page);
    await page.goto(`${BASE_URL}/en/units`, { waitUntil: "domcontentloaded" });
    await openSpotlight(page, "en");
    await page
      .getByRole("dialog")
      .getByText(/RECENT-01/)
      .first()
      .waitFor({ state: "visible", timeout: 15_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "a-recently-viewed-en.png"),
      fullPage: false,
    });
    await searchSpotlight(page, "9000333", /••••3333/);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "c-phone-masked-en.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "e-search-button-en.png"),
      clip: { x: 850, y: 0, width: 550, height: 140 },
    });
    await openSpotlight(page, "en");
    await searchSpotlight(page, "h1 3-1s", /\(H1\)\(3-1s\)/i);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "f-unit-code-brackets-en.png"),
      fullPage: false,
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
    await seedRecentInStorage(page);
    await page.goto(`${BASE_URL}/ar/units`, { waitUntil: "domcontentloaded" });
    await openSpotlight(page, "ar");
    await page
      .getByRole("dialog")
      .getByText(/RECENT-01/)
      .first()
      .waitFor({ state: "visible", timeout: 15_000 });
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "a-recently-viewed-ar.png"),
      fullPage: false,
    });
    await searchSpotlight(page, "احمد", /أحمد مُستَعرِض/);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "b-arabic-name-ar.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    await openSpotlight(page, "ar");
    await searchSpotlight(page, "Zed", /مالك مشارك/);
    await page.screenshot({
      path: path.join(ARTIFACT_ROOT, "d-co-owner-ar.png"),
      fullPage: false,
    });
    await context.close();
  }

  await browser.close();
  console.log(`Spotlight screenshots saved under ${ARTIFACT_ROOT}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());