/**
 * Fake fixture for official document type dropdown screenshots (FAKE-101 / Sample Owner One).
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const project = await prisma.project.upsert({
    where: { name: "GREEN AVENUE" },
    update: { unitCycleEnabled: true },
    create: { name: "GREEN AVENUE", unitCycleEnabled: true },
  });

  const nationalId = "29001011223344";
  let client = await prisma.client.findFirst({
    where: { nationalId },
  });
  if (!client) {
    client = await prisma.client.create({
      data: {
        name: "Sample Owner One",
        email: "sample-owner-one@example.test",
        nationalId,
        phone1: "+201555010001",
        address1: "12 Demo Street, Cairo",
      },
    });
  } else {
    client = await prisma.client.update({
      where: { id: client.id },
      data: {
        name: "Sample Owner One",
        email: "sample-owner-one@example.test",
        phone1: "+201555010001",
        address1: "12 Demo Street, Cairo",
      },
    });
  }

  const unit = await prisma.unit.upsert({
    where: {
      projectId_unitCode: { projectId: project.id, unitCode: "FAKE-101" },
    },
    update: { clientId: client.id },
    create: {
      projectId: project.id,
      unitCode: "FAKE-101",
      clientId: client.id,
      area: 120,
    },
  });

  console.log(`Official documents dropdown demo unit: ${unit.unitCode} (${unit.id})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());