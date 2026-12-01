/**
 * CS add-note dialog screenshots (fake local DB only).
 */
import fs from "fs";
import path from "path";
import { chromium, type Page } from "playwright";
import { PrismaClient } from "@prisma/client";

import { loginWalkthroughCsAgent } from "./lib/playwright-walkthrough-login";

const prisma = new PrismaClient();

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ARTIFACT_ROOT = "/opt/cursor/artifacts/cs-add-note";
const UNIT_CODE = process.env.WALKTHROUGH_UNIT_CODE ?? "CSADDNOTE-DEMO";
const REPLY_UNIT_CODE = process.env.WALKTHROUGH_REPLY_UNIT ?? "CALLLOG-AWAITING";

async function resolveUnitId(page: Page, locale: "en" | "ar"): Promise<string> {
  await page.goto(`${BASE_URL}/${locale}/units`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: new RegExp(UNIT_CODE, "i") }).first();
  await link.waitFor({ state: "visible", timeout: 120_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Unit link missing href");
  const match = href.match(/\/units\/([^/?#]+)/);
  if (!match?.[1]) throw new Error(`Could not parse unit id from ${href}`);
  return match[1];
}

async function openTimeline(page: Page, locale: "en" | "ar", unitId: string) {
  await page.goto(`${BASE_URL}/${locale}/units/${unitId}?tab=timeline`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("tab", { name: locale === "ar" ? /الخط الزمني|ملاحظات/i : /timeline/i }).click().catch(() => {});
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(ARTIFACT_ROOT, { recursive: true });
  const filePath = path.join(ARTIFACT_ROOT, name);
  await page.screenshot({ path: filePath, fullPage: false });
  console.log("saved", filePath);
}

async function runLocale(locale: "en" | "ar") {
  const cancelLabel = locale === "ar" ? /إلغاء/i : /cancel/i;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await loginWalkthroughCsAgent(page, BASE_URL, locale);
  const unitId = await resolveUnitId(page, locale);
  await openTimeline(page, locale, unitId);

  const addNoteLabel = locale === "ar" ? /إضافة ملاحظة|أضف ملاحظة/i : /add note/i;
  await page.getByRole("button", { name: addNoteLabel }).click();
  await page.getByRole("combobox").first().click();
  await shot(page, `01-picker-open-${locale}.png`);

  await page.keyboard.press("Escape");
  await page.getByRole("combobox").first().click();
  const outboundLabel =
    locale === "ar" ? /اتصال صادر/i : /outbound call/i;
  await page.getByRole("option", { name: outboundLabel }).click();
  const noAnswerLabel = locale === "ar" ? /لم يرد/i : /no answer/i;
  await page.getByRole("combobox").nth(1).click();
  await page.getByRole("option", { name: noAnswerLabel }).click();
  await shot(page, `02-outbound-no-answer-remind-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();
  await page.getByRole("button", { name: addNoteLabel }).click();
  await page.getByRole("combobox").first().click();
  const deptLabel = locale === "ar" ? /طلب من إدارة/i : /department request/i;
  await page.getByRole("option", { name: deptLabel }).click();
  await shot(page, `03-department-request-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();

  const replyUnit = await prisma.unit.findFirst({
    where: { unitCode: REPLY_UNIT_CODE },
    select: { id: true },
  });
  if (!replyUnit) throw new Error(`Unit ${REPLY_UNIT_CODE} not found`);
  await openTimeline(page, locale, replyUnit.id);
  const callsFilter = locale === "ar" ? /مكالمات/i : /^calls$/i;
  await page.getByRole("button", { name: callsFilter }).click();
  const awaitingPattern =
    locale === "ar" ? /في انتظار رد|بانتظار/i : /awaiting.*reply/i;
  const awaitingCard = page.locator("article").filter({ hasText: awaitingPattern }).first();
  await awaitingCard.waitFor({ state: "visible", timeout: 60_000 });
  const replyLabel = locale === "ar" ? /^رد$/ : /^reply$/i;
  await awaitingCard.getByRole("button", { name: replyLabel }).click({ timeout: 30_000 });
  await shot(page, `04-call-log-reply-dialog-${locale}.png`);

  await page.getByRole("button", { name: cancelLabel }).click();

  const repliedUnit = await prisma.unit.findFirst({
    where: { unitCode: "CALLLOG-REPLIED" },
    select: { id: true },
  });
  if (repliedUnit) {
    await openTimeline(page, locale, repliedUnit.id);
  }
  await shot(page, `05-timeline-replied-badges-${locale}.png`);

  await browser.close();
}

async function main() {
  try {
    await runLocale("en");
    await runLocale("ar");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});