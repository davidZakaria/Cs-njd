/**
 * Creates a TV kiosk DISPLAY user (fake/local use only).
 * Usage: npx tsx scripts/bootstrap-display-user.ts
 * Env: DISPLAY_USER_EMAIL, DISPLAY_USER_PASSWORD, DISPLAY_USER_NAME
 */
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";

async function main() {
  const email = (
    process.env.DISPLAY_USER_EMAIL ?? "tv-display@njd.local"
  ).toLowerCase();
  const password = process.env.DISPLAY_USER_PASSWORD ?? "ChangeMe-TvDisplay-8";
  const name = process.env.DISPLAY_USER_NAME ?? "Meeting Room TV";

  const hashed = await bcrypt.hash(password, 12);

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name,
      password: hashed,
      role: "DISPLAY",
      is2FAEnabled: false,
      twoFactorSecret: null,
      requiresPasswordChange: false,
      isActive: true,
    },
    update: {
      name,
      password: hashed,
      role: "DISPLAY",
      is2FAEnabled: false,
      twoFactorSecret: null,
      requiresPasswordChange: false,
      isActive: true,
    },
  });

  console.log(`DISPLAY user ready: ${user.email} (id ${user.id})`);
  console.log("Open /ar/tv or /en/tv after signing in with the credentials above.");
  console.log(
    "Revoke access anytime: disable the user or bump sessionVersion on the Users screen."
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());