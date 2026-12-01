/**
 * Screenshots for setup-2fa display bug fixes (fake seed users only).
 */
import "dotenv/config";

import * as fs from "node:fs";
import * as path from "node:path";

import { chromium, type Page } from "playwright";

const BASE = process.env.WALKTHROUGH_BASE_URL ?? "http://localhost:3000";
const OUT_DIR =
  process.env.WALKTHROUGH_OUT_DIR ??
  path.join(process.cwd(), "walkthrough-artifacts", "setup-2fa-fix");

const WALKTHROUGH_PASSWORD = "Walkthrough123!";
const ENABLED_AGENT = "2fa-stale-agent@test.local";
const PENDING_SETUP_AGENT = "2fa-approved-setup@test.local";

async function loginUser(
  page: Page,
  locale: "en" | "ar",
  email: string
) {
  await page.goto(`${BASE}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").waitFor({ state: "visible" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(WALKTHROUGH_PASSWORD);
  await page.getByRole("button", { name: /sign in|تسجيل الدخول/i }).click();
  await page.waitForURL(/setup-2fa|verify-2fa|dashboard|units/, {
    timeout: 90_000,
  });
}

async function captureTranslatedSetupError(page: Page, locale: "en" | "ar") {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/api/auth/setup-2fa", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ success: false, error: "QR_GENERATION_FAILED" }),
    });
  });

  await loginUser(page, locale, PENDING_SETUP_AGENT);
  if (!page.url().includes("setup-2fa")) {
    await page.goto(`${BASE}/${locale}/setup-2fa`);
  }

  await page
    .getByRole("alert")
    .filter({ hasText: locale === "ar" ? /تعذّر/ : /Could not load/i })
    .waitFor({ state: "visible", timeout: 30_000 });

  const startOver = page.getByRole("button", {
    name: locale === "ar" ? "البدء من جديد" : "Start over",
  });
  await startOver.waitFor({ state: "visible" });
  const startOverCount = await page
    .getByRole("button", {
      name: locale === "ar" ? "البدء من جديد" : "Start over",
    })
    .count();
  if (startOverCount !== 1) {
    throw new Error(`Expected 1 start-over button, found ${startOverCount}`);
  }

  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-translated-error-${locale}.png`),
    fullPage: true,
  });
}

async function captureSingleStartOver(page: Page, locale: "en" | "ar") {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/api/auth/setup-2fa", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ success: false, error: "USER_NOT_FOUND" }),
    });
  });

  await loginUser(page, locale, PENDING_SETUP_AGENT);
  if (!page.url().includes("setup-2fa")) {
    await page.goto(`${BASE}/${locale}/setup-2fa`);
  }
  const label = locale === "ar" ? "البدء من جديد" : "Start over";
  await page.getByRole("button", { name: label }).waitFor({ state: "visible" });
  const buttons = page.getByRole("button", { name: label });
  const n = await buttons.count();
  if (n !== 1) {
    throw new Error(`Expected 1 start-over button, found ${n}`);
  }

  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-single-start-over-${locale}.png`),
    fullPage: true,
  });
}

async function captureAlreadyEnabledRedirect(page: Page, locale: "en" | "ar") {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginUser(page, locale, ENABLED_AGENT);
  const before = page.url();
  await page.goto(`${BASE}/${locale}/setup-2fa`, { waitUntil: "load" });
  await page.waitForURL(/\/(verify-2fa|dashboard|units)/, { timeout: 30_000 });
  const after = page.url();
  if (after.includes("setup-2fa")) {
    throw new Error(`Expected redirect away from setup-2fa, still at ${after}`);
  }

  await page.screenshot({
    path: path.join(
      OUT_DIR,
      `setup-2fa-already-enabled-redirect-${locale}.png`
    ),
    fullPage: true,
  });

  console.log(`Already-enabled (${locale}): ${before} -> ${after}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await captureTranslatedSetupError(page, "en");
    await context.clearCookies();
    const pageAr = await context.newPage();
    await captureTranslatedSetupError(pageAr, "ar");
    await pageAr.close();

    await context.clearCookies();
    await captureSingleStartOver(page, "en");
    await context.clearCookies();
    const pageAr2 = await context.newPage();
    await captureSingleStartOver(pageAr2, "ar");
    await pageAr2.close();

    await context.clearCookies();
    await captureAlreadyEnabledRedirect(page, "en");
    await context.clearCookies();
    const pageAr3 = await context.newPage();
    await captureAlreadyEnabledRedirect(pageAr3, "ar");
    await pageAr3.close();

    console.log("Screenshots written to:", OUT_DIR);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});