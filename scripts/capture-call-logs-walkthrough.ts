/**
 * Real-app call log list, reply dialog, and thread screenshots (fake seed data).
 */
import fs from "fs";
import path from "path";
import { chromium, type Locator, type Page } from "playwright";
import { authenticator } from "otplib";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts";
const TEST_PASSWORD = "TestPassword1234!";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";
const CS_EMAIL = "demo-cs@test.local";

async function loginUser(page: Page, locale: "en" | "ar", email: string) {
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').waitFor({ state: "visible" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  const submit = page.locator('form button[type="submit"]');
  await submit.waitFor({ state: "visible" });
  await page.waitForFunction(
    () => !document.querySelector('form button[type="submit"]')?.hasAttribute("disabled")
  );
  await Promise.all([
    page.waitForURL(
      /\/(en|ar)\/(setup-2fa|verify-2fa|dashboard|units|cases|notifications|executive)/,
      { timeout: 90_000 }
    ),
    submit.click(),
  ]);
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

async function screenshotLocator(locator: Locator, fileName: string) {
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  await locator.screenshot({ path: path.join(ARTIFACT_ROOT, fileName) });
}

async function captureCallLogsTab(
  page: Page,
  locale: "en" | "ar",
  email: string,
  fileName: string
) {
  await loginUser(page, locale, email);
  await page.goto(`${BASE_URL}/${locale}/notifications?tab=callLogs`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("tab", { name: /call logs|سجل المكالمات/i }).waitFor();
  const panel = page.locator('[role="tabpanel"]').first();
  await screenshotLocator(panel, fileName);
}

async function captureUnitTimeline(
  page: Page,
  locale: "en" | "ar",
  unitCode: string,
  fileName: string
) {
  await page.goto(
    `${BASE_URL}/${locale}/units?query=${encodeURIComponent(unitCode)}`,
    { waitUntil: "domcontentloaded" }
  );
  const unitLink = page.getByRole("link", { name: new RegExp(unitCode, "i") }).first();
  await unitLink.waitFor({ timeout: 60_000 });
  await unitLink.click();
  await page.getByRole("tab", { name: /timeline|الجدول الزمني/i }).click();
  await page.getByRole("button", { name: /calls|المكالمات/i }).click();
  const timelineCard = page.locator("article").first().locator("..").locator("..");
  await screenshotLocator(timelineCard, fileName);
}

async function captureReplyDialog(
  page: Page,
  locale: "en" | "ar",
  fileName: string
) {
  const replyButton = page
    .getByRole("button", { name: /reply|رد/i })
    .first();
  await replyButton.waitFor({ timeout: 30_000 });
  await replyButton.click();
  const dialog = page.getByRole("dialog");
  await screenshotLocator(dialog, fileName);
  await page.keyboard.press("Escape");
}

async function main() {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  for (const locale of ["en", "ar"] as const) {
    const context = await browser.newContext({
      locale: locale === "ar" ? "ar-EG" : "en-US",
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    await captureCallLogsTab(
      page,
      locale,
      "demo-mgmt@test.local",
      `call_logs_inbox_manager_${locale}.png`
    );
    await captureUnitTimeline(
      page,
      locale,
      "CALLLOG-REPLIED",
      `call_log_unit_list_${locale}.png`
    );
    await loginUser(page, locale, CS_EMAIL);
    await captureUnitTimeline(
      page,
      locale,
      "CALLLOG-AWAITING",
      `call_log_unit_awaiting_${locale}.png`
    );
    await captureReplyDialog(page, locale, `call_log_reply_dialog_${locale}.png`);
    await captureUnitTimeline(
      page,
      locale,
      "CALLLOG-REPLIED",
      `call_log_unit_thread_${locale}.png`
    );
    await context.close();
  }

  await browser.close();
  console.log(`Call logs walkthrough screenshots → ${ARTIFACT_ROOT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});