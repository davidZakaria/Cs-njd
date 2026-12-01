/**
 * Real setup-2FA fix walkthrough (fake seed users, local DB only).
 *
 *   npx tsx scripts/seed-2fa-reset-walkthrough.ts
 *   npm run dev
 *   npx tsx scripts/capture-setup-2fa-fix-walkthrough.ts
 */
import "dotenv/config";

import * as fs from "node:fs";
import * as path from "node:path";

import { PrismaClient } from "@prisma/client";
import { chromium, type Page } from "playwright";

import { assertLocalWalkthroughDatabase } from "./lib/assert-local-walkthrough-db";

const BASE = process.env.WALKTHROUGH_BASE_URL ?? "http://localhost:3000";
const OUT_DIR =
  process.env.WALKTHROUGH_OUT_DIR ??
  path.join(process.cwd(), "walkthrough-artifacts", "setup-2fa-fix");

const WALKTHROUGH_PASSWORD = "Walkthrough123!";
const ENABLED_AGENT = "2fa-stale-agent@test.local";
const SETUP_SLOT_EMAILS = {
  "approval-en": "2fa-walk-approval-en@test.local",
  "approval-ar": "2fa-walk-approval-ar@test.local",
  "confirm-en": "2fa-walk-confirm-en@test.local",
  "confirm-ar": "2fa-walk-confirm-ar@test.local",
  "startover-en": "2fa-walk-startover-en@test.local",
  "startover-ar": "2fa-walk-startover-ar@test.local",
  "rate-ar": "2fa-walk-rate-ar@test.local",
} as const;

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

async function ensureSetupSlotUser(prisma: PrismaClient, email: string) {
  const bcrypt = await import("bcryptjs");
  const passwordHash = bcrypt.hashSync(WALKTHROUGH_PASSWORD, 10);
  await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: "2FA Walkthrough",
      password: passwordHash,
      role: "CS_AGENT",
      isActive: true,
      requiresPasswordChange: false,
      is2FAEnabled: false,
      twoFactorSecret: "WALKTHROUGH_PENDING_SECRET",
    },
    update: {
      password: passwordHash,
      isActive: true,
      is2FAEnabled: false,
      twoFactorSecret: "WALKTHROUGH_PENDING_SECRET",
    },
  });
  await prisma.twoFactorResetRequest.deleteMany({
    where: { user: { email } },
  });
}

async function loginToSetup(
  page: Page,
  locale: "en" | "ar",
  email: string
) {
  await loginUser(page, locale, email);
  if (!page.url().includes("setup-2fa")) {
    await page.goto(`${BASE}/${locale}/setup-2fa`);
    await page.waitForURL(/setup-2fa/, { timeout: 30_000 });
  }
  await page.getByRole("img", { name: /QR|رمز QR/i }).waitFor({
    state: "visible",
    timeout: 60_000,
  });
}

async function markSetupUserEnrolled(prisma: PrismaClient, email: string) {
  const user = await prisma.user.update({
    where: { email },
    data: { is2FAEnabled: true },
    select: { id: true },
  });
  return user.id;
}

async function captureApprovalRequired(
  page: Page,
  locale: "en" | "ar",
  prisma: PrismaClient,
  email: string
) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await ensureSetupSlotUser(prisma, email);
  await loginToSetup(page, locale, email);
  const userId = await markSetupUserEnrolled(prisma, email);
  await prisma.twoFactorResetRequest.deleteMany({ where: { userId } });
  await prisma.twoFactorResetRequest.create({
    data: { userId, status: "PENDING", requestedAt: new Date() },
  });
  await page.reload({ waitUntil: "networkidle" });

  const expected =
    locale === "ar"
      ? /تطبيق المصادقة الحالي ما زال فعّالًا/
      : /Your current authenticator is still active/i;
  await page.getByRole("alert").filter({ hasText: expected }).waitFor({
    state: "visible",
    timeout: 30_000,
  });

  const startOverLabel = locale === "ar" ? "البدء من جديد" : "Start over";
  const startOverCount = await page.getByRole("button", { name: startOverLabel }).count();
  if (startOverCount !== 1) {
    throw new Error(`Expected 1 start-over button, found ${startOverCount}`);
  }

  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-approval-required-${locale}.png`),
    fullPage: true,
  });
}

async function captureConfirmAlreadyEnabled(
  page: Page,
  locale: "en" | "ar",
  prisma: PrismaClient,
  email: string
) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await ensureSetupSlotUser(prisma, email);
  await loginToSetup(page, locale, email);

  const secret = await page.locator(".font-mono").first().textContent();
  if (!secret?.trim()) {
    throw new Error("Expected pending setup secret on page");
  }

  await markSetupUserEnrolled(prisma, email);

  await page.locator("#token").fill("123456");
  const continueLabel = locale === "ar" ? /متابعة/ : /continue/i;
  await Promise.all([
    page.waitForURL(/verify-2fa|dashboard/, { timeout: 60_000 }),
    page.getByRole("button", { name: continueLabel }).click(),
  ]);

  if (await page.getByText(/QR was reset|تم إعادة ضبط رمز QR/i).isVisible().catch(() => false)) {
    throw new Error("Unexpected QR reset message after confirm when 2FA already enabled");
  }

  const backLink =
    locale === "ar" ? /العودة لتسجيل الدخول/i : /Back to login/i;
  await page.getByRole("button", { name: backLink }).waitFor({
    state: "visible",
    timeout: 15_000,
  });

  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-confirm-already-enabled-${locale}.png`),
    fullPage: true,
  });
}

async function captureSingleStartOver(
  page: Page,
  locale: "en" | "ar",
  prisma: PrismaClient,
  email: string
) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await ensureSetupSlotUser(prisma, email);
  await loginToSetup(page, locale, email);
  const userId = await markSetupUserEnrolled(prisma, email);
  await prisma.twoFactorResetRequest.create({
    data: { userId, status: "PENDING", requestedAt: new Date() },
  });
  await page.reload({ waitUntil: "networkidle" });
  const startOverLabel = locale === "ar" ? "البدء من جديد" : "Start over";
  await page.getByRole("button", { name: startOverLabel }).waitFor({ state: "visible" });
  const n = await page
    .getByRole("button", { name: locale === "ar" ? "البدء من جديد" : "Start over" })
    .count();
  if (n !== 1) {
    throw new Error(`Expected 1 start-over button, found ${n}`);
  }
  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-single-start-over-${locale}.png`),
    fullPage: true,
  });
}

async function captureSetupNotAllowedRedirect(page: Page, locale: "en" | "ar") {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await loginUser(page, locale, ENABLED_AGENT);
  await page.goto(`${BASE}/${locale}/setup-2fa`);
  await page.waitForURL(/verify-2fa|dashboard/, { timeout: 30_000 });
  if (page.url().includes("setup-2fa")) {
    throw new Error(`Expected redirect away from setup-2fa, still at ${page.url()}`);
  }
  const backLink =
    locale === "ar" ? /العودة لتسجيل الدخول/i : /Back to login/i;
  if (page.url().includes("verify-2fa")) {
    await page.getByRole("button", { name: backLink }).waitFor({
      state: "visible",
      timeout: 15_000,
    });
  }
  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-already-enabled-redirect-${locale}.png`),
    fullPage: true,
  });
}

async function captureRateLimited(
  page: Page,
  locale: "ar",
  prisma: PrismaClient,
  email: string
) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await ensureSetupSlotUser(prisma, email);
  await loginToSetup(page, locale, email);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await page.reload({ waitUntil: "networkidle" });
  }
  await page
    .getByRole("alert")
    .filter({ hasText: /محاولات كثيرة\. انتظر دقيقة/i })
    .waitFor({ state: "visible", timeout: 30_000 });
  await page.screenshot({
    path: path.join(OUT_DIR, `setup-2fa-rate-limited-${locale}.png`),
    fullPage: true,
  });
}

async function main() {
  assertLocalWalkthroughDatabase();

  const only = process.env.WALKTHROUGH_ONLY?.trim();
  const prisma = new PrismaClient();
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    context.setDefaultTimeout(60_000);

    try {
      if (only === "rate-limited") {
        const ratePage = await context.newPage();
        await ratePage.setViewportSize({ width: 1440, height: 900 });
        await captureRateLimited(
          ratePage,
          "ar",
          prisma,
          SETUP_SLOT_EMAILS["rate-ar"]
        );
        await ratePage.close();
        console.log("Screenshots written to:", OUT_DIR);
        return;
      }

      for (const locale of ["en", "ar"] as const) {
        const page = await context.newPage();
        await page.setViewportSize({ width: 1440, height: 900 });
        await captureApprovalRequired(
          page,
          locale,
          prisma,
          SETUP_SLOT_EMAILS[`approval-${locale}`]
        );
        await page.close();
        await context.clearCookies();
      }

      for (const locale of ["en", "ar"] as const) {
        const page = await context.newPage();
        await page.setViewportSize({ width: 1440, height: 900 });
        await captureConfirmAlreadyEnabled(
          page,
          locale,
          prisma,
          SETUP_SLOT_EMAILS[`confirm-${locale}`]
        );
        await page.close();
        await context.clearCookies();
      }

      for (const locale of ["en", "ar"] as const) {
        const page = await context.newPage();
        await page.setViewportSize({ width: 1440, height: 900 });
        await captureSingleStartOver(
          page,
          locale,
          prisma,
          SETUP_SLOT_EMAILS[`startover-${locale}`]
        );
        await page.close();
        await context.clearCookies();
      }

      for (const locale of ["en", "ar"] as const) {
        const page = await context.newPage();
        await page.setViewportSize({ width: 1440, height: 900 });
        await captureSetupNotAllowedRedirect(page, locale);
        await page.close();
        await context.clearCookies();
      }

      const ratePage = await context.newPage();
      await ratePage.setViewportSize({ width: 1440, height: 900 });
      await captureRateLimited(
        ratePage,
        "ar",
        prisma,
        SETUP_SLOT_EMAILS["rate-ar"]
      );
      await ratePage.close();

      console.log("Screenshots written to:", OUT_DIR);
    } finally {
      await browser.close();
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});