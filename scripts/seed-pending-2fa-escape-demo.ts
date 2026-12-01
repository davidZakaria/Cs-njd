/**
 * Minimal fake DB user for pending-2FA escape screenshots.
 * Usage: npx tsx scripts/seed-pending-2fa-escape-demo.ts
 */
import "dotenv/config";
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const EMAIL = "pending-2fa-screenshot@test.local";
const PASSWORD = "TestPassword1234!";
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";

async function main() {
  const password = bcrypt.hashSync(PASSWORD, 10);

  await prisma.user.upsert({
    where: { email: EMAIL },
    create: {
      email: EMAIL,
      name: "Pending 2FA Screenshot User",
      role: Role.CS_AGENT,
      password,
      is2FAEnabled: true,
      twoFactorSecret: TOTP_SECRET,
      requiresPasswordChange: false,
    },
    update: {
      password,
      is2FAEnabled: true,
      twoFactorSecret: TOTP_SECRET,
      requiresPasswordChange: false,
      deletedAt: null,
    },
  });

  console.log(`Seeded ${EMAIL} / ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });