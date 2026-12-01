/**
 * CS add-note dialog screenshots (fake local DB only).
 */
import fs from "fs";
import path from "path";
import { chromium, type Locator, type Page } from "playwright";
import { PrismaClient } from "@prisma/client";

import { loginWalkthroughCsAgent } from "./lib/playwright-walkthrough-login";

const prisma = new PrismaClient();

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/cs-add-note";
const UNIT_CODE = process.env.WALKTHROUGH_UNIT_CODE ?? "CSADDNOTE-DEMO";
const REPLY_UNIT_CODE = process.env.WALKTHROUGH_REPLY_UNIT ?? "CALLLOG-AWAITING";

async function resolveUnitId(page: Page): Promise<string> {
  await page.goto(`${BASE_URL}/en/units`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: new RegExp(UNIT_CODE, "i") }).first();
  await link.waitFor({ state: "visible", timeout: 120_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Unit link missing href");
  const match = href.match(/\/units\/([^/?#]+)/);
  if (!match?.[1]) throw new Error(`Could not parse unit id from ${href}`);
  return match[1];
}

async function openNotesTab(page: Page, locale: "en" | "ar", unitId: string) {
  await page.goto(`${BASE_URL}/${locale}/units/${unitId}`, {
    waitUntil: "domcontentloaded",
  });
  const tabPattern =
    locale === "ar"
      ? /سجل ملاحظات خدمة العملاء|الخط الزمني/i
      : /customer service notes log/i;
  await page.getByRole("tab", { name: tabPattern }).click();
  await page.getByRole("tab", { name: tabPattern }).waitFor({
    state: "visible",
    timeout: 30_000,
  });
}

function timelineCard(page: Page, locale: "en" | "ar"): Locator {
  const titlePattern =
    locale === "ar"
      ? /سجل ملاحظات خدمة العملاء/
      : /customer service notes log/i;
  return page
    .locator('[data-slot="card-title"]', { hasText: titlePattern })
    .locator("xpath=ancestor::*[@data-slot='card'][1]");
}

async function shot(page: Page, name: string, clip?: Locator) {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const filePath = path.join(ARTIFACT_ROOT, name);
  if (clip) {
    await clip.screenshot({ path: filePath });
  } else {
    await page.screenshot({ path: filePath, fullPage: false });
  }
  console.log("saved", filePath);
}

async function runLocale(locale: "en" | "ar", demoUnitId: string) {
  const cancelLabel = locale === "ar" ? /إلغاء/i : /cancel/i;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await loginWalkthroughCsAgent(page, BASE_URL, locale);
  await openNotesTab(page, locale, demoUnitId);

  const addNoteLabel =
    locale === "ar" ? /إضافة ملاحظة|أضف ملاحظة/i : /add note/i;
  await page.getByRole("button", { name: addNoteLabel }).click();
  const kindTrigger = page.getByRole("dialog").getByRole("combobox").first();
  await kindTrigger.click();
  const listbox = page.getByRole("listbox");
  await listbox.waitFor({ state: "visible", timeout: 15_000 });
  await shot(page, `01-picker-open-${locale}.png`);

  await page.keyboard.press("Escape");
  await kindTrigger.click();
  const outboundLabel =
    locale === "ar" ? /اتصال صادر/i : /outbound call/i;
  await page.getByRole("option", { name: outboundLabel }).click();
  const outcomeTrigger = page
    .getByRole("dialog")
    .getByRole("combobox")
    .filter({ hasNotText: outboundLabel })
    .first();
  await outcomeTrigger.click();
  const noAnswerLabel = locale === "ar" ? /لم يرد/i : /no answer/i;
  await page.getByRole("option", { name: noAnswerLabel }).click();
  await shot(page, `02-outbound-no-answer-remind-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();
  await page.getByRole("button", { name: addNoteLabel }).click();
  await kindTrigger.click();
  const deptLabel = locale === "ar" ? /طلب من إدارة/i : /department request/i;
  await page.getByRole("option", { name: deptLabel }).click();
  await shot(page, `03-department-request-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();

  const replyUnit = await prisma.unit.findFirst({
    where: { unitCode: REPLY_UNIT_CODE },
    select: { id: true },
  });
  if (!replyUnit) throw new Error(`Unit ${REPLY_UNIT_CODE} not found`);
  await openNotesTab(page, locale, replyUnit.id);
  const callsFilter = locale === "ar" ? /مكالمات/i : /^calls$/i;
  await page.getByRole("button", { name: callsFilter }).click();
  const awaitingPattern =
    locale === "ar" ? /في انتظار رد|بانتظار/i : /awaiting.*reply/i;
  const awaitingCard = page
    .locator("article")
    .filter({ hasText: awaitingPattern })
    .first();
  await awaitingCard.waitFor({ state: "visible", timeout: 60_000 });
  const replyLabel = locale === "ar" ? /رد/i : /reply/i;
  await awaitingCard.getByRole("button", { name: replyLabel }).click({
    timeout: 30_000,
  });
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 15_000 });
  await page.waitForFunction(
    () => {
      const node = document.querySelector('[role="dialog"][data-open]');
      if (!node) return true;
      const style = window.getComputedStyle(node);
      const opacity = Number.parseFloat(style.opacity);
      return !Number.isNaN(opacity) && opacity >= 0.99;
    },
    undefined,
    { timeout: 5_000 }
  ).catch(() => {});
  await page.waitForTimeout(350);
  await shot(page, `04-call-log-reply-dialog-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();

  await openNotesTab(page, locale, demoUnitId);
  const card = timelineCard(page, locale);
  await card.scrollIntoViewIfNeeded();
  await page
    .locator("article")
    .filter({
      hasText:
        locale === "ar"
          ? /سداد وأقساط|اتصال صادر|رد على مكالمة|تم الرد/i
          : /payments|outbound call|call log reply|no answer|cs replied/i,
    })
    .first()
    .scrollIntoViewIfNeeded();
  await shot(page, `05-timeline-replied-badges-${locale}.png`, card);

  await browser.close();
}

async function capturePickerAndReplyDialogs(demoUnitId: string) {
  for (const locale of ["en", "ar"] as const) {
    const cancelLabel = locale === "ar" ? /إلغاء/i : /cancel/i;
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await loginWalkthroughCsAgent(page, BASE_URL, locale);
    await openNotesTab(page, locale, demoUnitId);
    const addNoteLabel =
      locale === "ar" ? /إضافة ملاحظة|أضف ملاحظة/i : /add note/i;
    await page.getByRole("button", { name: addNoteLabel }).click();
    const kindTrigger = page.getByRole("dialog").getByRole("combobox").first();
    await kindTrigger.click();
    await page.getByRole("listbox").waitFor({ state: "visible", timeout: 15_000 });
    await shot(page, `01-picker-open-${locale}.png`);
    await page.getByRole("button", { name: cancelLabel }).click();

    const replyUnit = await prisma.unit.findFirst({
      where: { unitCode: REPLY_UNIT_CODE },
      select: { id: true },
    });
    if (!replyUnit) throw new Error(`Unit ${REPLY_UNIT_CODE} not found`);
    await openNotesTab(page, locale, replyUnit.id);
    await page.getByRole("button", { name: locale === "ar" ? /مكالمات/i : /^calls$/i }).click();
    const awaitingCard = page
      .locator("article")
      .filter({
        hasText:
          locale === "ar" ? /في انتظار رد|بانتظار/i : /awaiting.*reply/i,
      })
      .first();
    await awaitingCard.waitFor({ state: "visible", timeout: 60_000 });
    const replyLabel = locale === "ar" ? /رد/i : /reply/i;
    await awaitingCard.getByRole("button", { name: replyLabel }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(350);
    await shot(page, `04-call-log-reply-dialog-${locale}.png`);
    await browser.close();
  }
}

async function main() {
  try {
    const demoUnit =
      (await prisma.unit.findFirst({
        where: { unitCode: UNIT_CODE },
        select: { id: true },
      })) ?? null;
    if (!demoUnit) throw new Error(`Unit ${UNIT_CODE} not found — run seed first`);
    const mode = process.env.CAPTURE_MODE ?? "dialogs-only";
    if (mode === "full") {
      await runLocale("en", demoUnit.id);
      await runLocale("ar", demoUnit.id);
    } else {
      await capturePickerAndReplyDialogs(demoUnit.id);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});