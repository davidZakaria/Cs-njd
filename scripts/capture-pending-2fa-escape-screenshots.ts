/**
 * Capture verify-2FA back-to-login link screenshots (EN + AR).
 *
 * Live app (preferred when Postgres is available):
 *   npx tsx scripts/seed-pending-2fa-escape-demo.ts
 *   npm run build && npm run start
 *   npx tsx scripts/capture-pending-2fa-escape-screenshots.ts
 *
 * Static fixtures (no DB): set CAPTURE_STATIC_PREVIEW=1
 */
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ARTIFACT_ROOT = "/opt/cursor/artifacts";
const BASE_URL = process.env.CAPTURE_BASE_URL ?? "http://127.0.0.1:3000";
const EMAIL = "pending-2fa-screenshot@test.local";
const PASSWORD = "TestPassword1234!";
const FIXTURES_DIR = path.dirname(fileURLToPath(import.meta.url));

async function contextClearCookies(page: import("playwright").Page) {
  await page.context().clearCookies();
}

async function loginToVerify2fa(page: import("playwright").Page, locale: "en" | "ar") {
  await contextClearCookies(page);
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.locator('input[name="email"]').waitFor({ state: "visible", timeout: 90_000 });
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  const submit = page.locator('form button[type="submit"]');
  await Promise.all([
    page.waitForURL(new RegExp(`/${locale}/verify-2fa`), { timeout: 90_000 }),
    submit.click(),
  ]);
  await page
    .getByRole("button", {
      name: locale === "en"
        ? /back to login/i
        : /العودة لتسجيل الدخول/,
    })
    .waitFor({ timeout: 30_000 });
}

async function captureLoginAfterBackLink(
  page: import("playwright").Page,
  locale: "en" | "ar"
) {
  const backLink = page.getByRole("button", {
    name: locale === "en" ? /back to login/i : /العودة لتسجيل الدخول/,
  });
  await Promise.all([
    page.waitForURL(new RegExp(`/${locale}/login(\\?|$)`), { timeout: 90_000 }),
    backLink.click(),
  ]);
  await page.locator('input[name="email"]').waitFor({ state: "visible" });
  if (page.url().includes("verify-2fa")) {
    throw new Error(`Expected login after back link, still on ${page.url()}`);
  }
}

async function captureStaticPreview(page: import("playwright").Page, locale: "en" | "ar") {
  const file = path.join(
    FIXTURES_DIR,
    "fixtures",
    `verify-2fa-back-link-preview-${locale}.html`
  );
  await page.goto(`file://${file}`, { waitUntil: "domcontentloaded" });
}

async function main() {
  await import("node:fs/promises").then((fs) => fs.mkdir(ARTIFACT_ROOT, { recursive: true }));

  const useStatic = process.env.CAPTURE_STATIC_PREVIEW === "1";
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });

  for (const locale of ["en", "ar"] as const) {
    const page = await context.newPage();
    if (useStatic) {
      await captureStaticPreview(page, locale);
      await page.screenshot({
        path: path.join(ARTIFACT_ROOT, `verify-2fa-back-to-login-${locale}.png`),
        fullPage: true,
      });
    } else {
      await loginToVerify2fa(page, locale);
      await page.screenshot({
        path: path.join(ARTIFACT_ROOT, `verify-2fa-back-to-login-${locale}.png`),
        fullPage: true,
      });
      await captureLoginAfterBackLink(page, locale);
      await page.screenshot({
        path: path.join(
          ARTIFACT_ROOT,
          `login-after-pending-2fa-escape-${locale}.png`
        ),
        fullPage: true,
      });
    }
    await page.close();
  }

  await browser.close();
  console.log(`Pending 2FA escape screenshots saved to ${ARTIFACT_ROOT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});