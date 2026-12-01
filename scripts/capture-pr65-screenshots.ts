/**
 * PR #65 screenshot artifacts (fake local DB only).
 */
import fs from "fs";
import path from "path";
import { chromium, type Page } from "playwright";
import { authenticator } from "otplib";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/pr65";
const TEST_PASSWORD = "TestPassword1234!";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";
const UNIT_CODE = process.env.WALKTHROUGH_UNIT_CODE ?? "CALLLOG-REPLIED";

async function loginManagement(page: Page, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill("demo-mgmt@test.local");
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  const submit = page.locator('form button[type="submit"]');
  await submit.waitFor({ state: "visible" });
  await submit.click();
  await page.waitForURL(
    /\/(en|ar)\/(setup-2fa|verify-2fa|dashboard|units|cases|notifications|executive)/,
    { timeout: 90_000 }
  );
  if (page.url().includes("verify-2fa")) {
    const code = authenticator.generate(TOTP_SECRET);
    const tokenInput = page.locator("#token");
    await tokenInput.fill("");
    await tokenInput.pressSequentially(code, { delay: 30 });
    await Promise.all([
      page.waitForURL(
        /\/(en|ar)\/(dashboard|units|cases|notifications|executive)/,
        { timeout: 90_000 }
      ),
      page.getByRole("button", { name: /continue|متابعة/i }).click(),
    ]);
  }
}

async function resolveUnitId(page: Page, locale: "en" | "ar"): Promise<string> {
  await page.goto(`${BASE_URL}/${locale}/units`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: new RegExp(UNIT_CODE, "i") }).first();
  await link.waitFor({ state: "visible", timeout: 60_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Unit link missing href");
  const match = href.match(/\/units\/([^/?#]+)/);
  if (!match?.[1]) throw new Error(`Could not parse unit id from ${href}`);
  return match[1];
}

async function setColorScheme(
  page: Page,
  scheme: "light" | "dark"
) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.evaluate((mode) => {
    localStorage.setItem("theme", mode);
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, scheme);
}

function timelineCard(page: Page, locale: "en" | "ar") {
  const titlePattern =
    locale === "ar"
      ? /سجل ملاحظات خدمة العملاء/
      : /customer service notes log/i;
  return page
    .locator('[data-slot="card-title"]', { hasText: titlePattern })
    .locator("xpath=ancestor::*[@data-slot='card'][1]");
}

async function captureTimeline(
  page: Page,
  locale: "en" | "ar",
  scheme: "light" | "dark",
  unitId: string,
  fileName: string
) {
  await setColorScheme(page, scheme);
  await page.goto(`${BASE_URL}/${locale}/units/${unitId}?tab=timeline`, {
    waitUntil: "networkidle",
  });
  const panel = timelineCard(page, locale);
  await panel.waitFor({ state: "visible", timeout: 60_000 });
  await panel.screenshot({ path: path.join(ARTIFACT_ROOT, fileName) });
}

async function captureAddNoteDialog(page: Page, locale: "en" | "ar") {
  const unitId = await resolveUnitId(page, locale);
  await page.goto(`${BASE_URL}/${locale}/units/${unitId}?tab=timeline`, {
    waitUntil: "domcontentloaded",
  });
  const addBtn = page.getByRole("button", {
    name: /add note|إضافة ملاحظة/i,
  });
  await addBtn.click();
  const noteDialog = page.getByRole("dialog", { name: /add note|إضافة ملاحظة/i });
  await noteDialog.waitFor({ state: "visible" });
  const dateTrigger = noteDialog.locator('button[id="create-follow-up"]');
  await dateTrigger.click();
  await page.waitForTimeout(400);
  await noteDialog.screenshot({
      path: path.join(
        ARTIFACT_ROOT,
        `unit_timeline_add_note_datepicker_${locale}.png`
      ),
    });
}

async function captureCallsFilter(page: Page, locale: "en" | "ar", unitId: string) {
  await page.goto(`${BASE_URL}/${locale}/units/${unitId}?tab=timeline`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("button", { name: /^calls$|^مكالمات$/i }).click();
  await page.waitForTimeout(300);
  const panel = timelineCard(page, locale);
  await panel.screenshot({
    path: path.join(ARTIFACT_ROOT, `unit_timeline_calls_filter_${locale}.png`),
  });
}

async function captureCallLogsInbox(page: Page, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/notifications?tab=callLogs`, {
    waitUntil: "domcontentloaded",
  });
  const tabs = page.locator('[role="tablist"]');
  await tabs.waitFor({ state: "visible" });
  const overdueTab = page.getByRole("tab", {
    name: /overdue|المهام المتأخرة/i,
  });
  if ((await overdueTab.count()) > 0) {
    throw new Error("Overdue tab should be hidden");
  }
  const panel = page.locator('[role="tabpanel"]').first();
  await panel.screenshot({
    path: path.join(ARTIFACT_ROOT, `notifications_call_logs_${locale}.png`),
  });
}

async function captureLocale(
  page: Page,
  locale: "en" | "ar",
  unitId: string
) {
  for (const scheme of ["light", "dark"] as const) {
    await captureTimeline(
      page,
      locale,
      scheme,
      unitId,
      `unit_timeline_${locale}_${scheme}.png`
    );
  }

  await captureCallsFilter(page, locale, unitId);
  await captureAddNoteDialog(page, locale);
  await captureCallLogsInbox(page, locale);
}

async function main() {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1400, height: 900 },
  });
  const page = await context.newPage();

  // One login + 2FA avoids auth rate limits when capturing EN and AR locales.
  await loginManagement(page, "en");
  const unitIdEn = await resolveUnitId(page, "en");
  await captureLocale(page, "en", unitIdEn);

  const unitIdAr = await resolveUnitId(page, "ar");
  await captureLocale(page, "ar", unitIdAr);

  await context.close();
  await browser.close();
  console.log(`Screenshots saved under ${ARTIFACT_ROOT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});