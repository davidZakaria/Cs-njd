/**
 * Screenshots: CS agent B adds a note on another agent's unit (AR).
 */
import fs from "fs";
import path from "path";
import { chromium, type Page } from "playwright";
import { authenticator } from "otplib";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/pr-cs-any-unit";
const TEST_PASSWORD = "TestPassword1234!";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";
const CS_B_EMAIL = "demo-cs-b@test.local";
const UNIT_CODE = "CALLLOG-AWAITING";

async function login(page: Page, email: string, locale: "en" | "ar") {
  await page.goto(`${BASE_URL}/${locale}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  const submit = page.locator('form button[type="submit"]');
  await submit.click();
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

async function resolveUnitId(page: Page, locale: "ar"): Promise<string> {
  await page.goto(`${BASE_URL}/${locale}/units`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: new RegExp(UNIT_CODE, "i") }).first();
  await link.waitFor({ state: "visible", timeout: 60_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Unit link missing href");
  const match = href.match(/\/units\/([^/?#]+)/);
  if (!match?.[1]) throw new Error(`Could not parse unit id from ${href}`);
  return match[1];
}

function timelineCard(page: Page) {
  return page
    .locator('[data-slot="card-title"]', {
      hasText: /سجل ملاحظات خدمة العملاء/,
    })
    .locator("xpath=ancestor::*[@data-slot='card'][1]");
}

async function main() {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "ar-EG",
    viewport: { width: 1400, height: 900 },
  });
  const page = await context.newPage();

  await login(page, CS_B_EMAIL, "ar");
  const unitId = await resolveUnitId(page, "ar");
  await page.goto(`${BASE_URL}/ar/units/${unitId}?tab=timeline`, {
    waitUntil: "networkidle",
  });

  await page.getByRole("button", { name: /إضافة ملاحظة/i }).click();
  const dialog = page.getByRole("dialog", { name: /إضافة ملاحظة/i });
  await dialog.waitFor({ state: "visible" });
  await dialog.locator("textarea").fill("رد من موظف آخر على وحدة زميل.");
  await dialog.getByRole("button", { name: /^حفظ$/i }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });

  const panel = timelineCard(page);
  await panel.waitFor({ state: "visible" });
  await panel.screenshot({
    path: path.join(ARTIFACT_ROOT, "cs_agent_b_note_on_other_unit_ar.png"),
  });

  await context.close();

  const mgmtContext = await browser.newContext({
    locale: "ar-EG",
    viewport: { width: 1400, height: 900 },
  });
  const mgmtPage = await mgmtContext.newPage();
  await login(mgmtPage, "demo-mgmt@test.local", "ar");
  await mgmtPage.goto(`${BASE_URL}/ar/notifications?tab=callLogs`, {
    waitUntil: "domcontentloaded",
  });
  await mgmtPage.waitForTimeout(500);
  await mgmtPage.locator('[role="tabpanel"]').first().screenshot({
    path: path.join(ARTIFACT_ROOT, "call_logs_replied_by_other_cs_ar.png"),
  });
  await mgmtContext.close();
  await browser.close();
  console.log(`Screenshots saved under ${ARTIFACT_ROOT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});