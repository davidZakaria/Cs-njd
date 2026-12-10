/**
 * Fake local-only data for spotlight search screenshots.
 * Run: npx tsx scripts/seed-spotlight-walkthrough.ts
 */
import "dotenv/config";
import { PrismaClient, UnitClientRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const PASSWORD_HASH = bcrypt.hashSync("TestPassword1234!", 10);
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";

async function upsertDemoCs() {
  return prisma.user.upsert({
    where: { email: "demo-cs@test.local" },
    update: {
      password: PASSWORD_HASH,
      is2FAEnabled: true,
      twoFactorSecret: TOTP_SECRET,
      requiresPasswordChange: false,
    },
    create: {
      email: "demo-cs@test.local",
      name: "Demo CS Agent",
      role: "CS_AGENT",
      password: PASSWORD_HASH,
      is2FAEnabled: true,
      twoFactorSecret: TOTP_SECRET,
      requiresPasswordChange: false,
    },
  });
}

async function main() {
  await upsertDemoCs();

  const project =
    (await prisma.project.findFirst({ where: { name: "Spotlight Demo" } })) ??
    (await prisma.project.create({ data: { name: "Spotlight Demo" } }));

  const recentClient = await prisma.client.upsert({
    where: { nationalId: "SPOTLIGHT-RECENT-001" },
    update: { name: "Fake Recent Owner" },
    create: {
      name: "Fake Recent Owner",
      nationalId: "SPOTLIGHT-RECENT-001",
      phone1: "01090001111",
    },
  });

  const ahmedClient = await prisma.client.upsert({
    where: { nationalId: "SPOTLIGHT-AHMED-001" },
    update: { name: "أحمد مُستَعرِض" },
    create: {
      name: "أحمد مُستَعرِض",
      nationalId: "SPOTLIGHT-AHMED-001",
      phone1: "01090002222",
    },
  });

  const phoneClient = await prisma.client.upsert({
    where: { nationalId: "SPOTLIGHT-PHONE-001" },
    update: { name: "Fake Phone Owner", phone1: "+20 109 000 3333" },
    create: {
      name: "Fake Phone Owner",
      nationalId: "SPOTLIGHT-PHONE-001",
      phone1: "+20 109 000 3333",
    },
  });

  const primaryCo = await prisma.client.upsert({
    where: { nationalId: "SPOTLIGHT-CO-PRI-001" },
    update: { name: "Fake Primary Owner" },
    create: {
      name: "Fake Primary Owner",
      nationalId: "SPOTLIGHT-CO-PRI-001",
      phone1: "01090004444",
    },
  });

  const coOwner = await prisma.client.upsert({
    where: { nationalId: "SPOTLIGHT-CO-SEC-001" },
    update: { name: "Fake Co Owner Zed" },
    create: {
      name: "Fake Co Owner Zed",
      nationalId: "SPOTLIGHT-CO-SEC-001",
      phone1: "01090005555",
    },
  });

  async function upsertUnit(
    unitCode: string,
    clientId: string,
    links?: Array<{ clientId: string; role: UnitClientRole }>
  ) {
    const unit = await prisma.unit.upsert({
      where: {
        projectId_unitCode: { projectId: project.id, unitCode },
      },
      update: { clientId },
      create: {
        projectId: project.id,
        unitCode,
        clientId,
      },
    });

    if (links) {
      for (const link of links) {
        await prisma.unitClient.upsert({
          where: {
            unitId_clientId: { unitId: unit.id, clientId: link.clientId },
          },
          update: { role: link.role },
          create: {
            unitId: unit.id,
            clientId: link.clientId,
            role: link.role,
          },
        });
      }
    }

    return unit;
  }

  await upsertUnit("RECENT-01", recentClient.id, [
    { clientId: recentClient.id, role: "PRIMARY" },
  ]);
  await upsertUnit("(H1)(3-1s)", ahmedClient.id, [
    { clientId: ahmedClient.id, role: "PRIMARY" },
  ]);
  await upsertUnit("PHONE-55", phoneClient.id, [
    { clientId: phoneClient.id, role: "PRIMARY" },
  ]);
  await upsertUnit("CO-77", primaryCo.id, [
    { clientId: primaryCo.id, role: "PRIMARY" },
    { clientId: coOwner.id, role: "CO_OWNER" },
  ]);

  console.log("Spotlight walkthrough seed complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());