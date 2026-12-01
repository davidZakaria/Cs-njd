/**
 * Fake unit timeline data for CS add-note screenshot walkthrough.
 */
import "dotenv/config";
import { CALL_LOG_NOTE_MARKER } from "../lib/calls/call-log-notes";
import { PrismaClient, Role, UnitRequestStatus, UnitRequestType } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const TEST_PASSWORD = "TestPassword1234!";
const PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 10);
const TOTP_SECRET = "JBSWY3DPEHPK3PXP";

async function ensureUser(email: string, name: string, role: Role) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        password: PASSWORD_HASH,
        is2FAEnabled: true,
        twoFactorSecret: TOTP_SECRET,
        requiresPasswordChange: false,
        isActive: true,
      },
    });
  }
  return prisma.user.create({
    data: {
      email,
      name,
      role,
      password: PASSWORD_HASH,
      is2FAEnabled: true,
      twoFactorSecret: TOTP_SECRET,
      requiresPasswordChange: false,
      isActive: true,
    },
  });
}

async function main() {
  const csAgent = await ensureUser(
    "demo-cs@test.local",
    "Demo CS Agent",
    "CS_AGENT"
  );
  const community = await ensureUser(
    "demo-community@test.local",
    "Demo Community",
    "COMMUNITY_MANAGEMENT"
  );

  const project =
    (await prisma.project.findFirst({ where: { name: "CS Add Note Walkthrough" } })) ??
    (await prisma.project.create({ data: { name: "CS Add Note Walkthrough" } }));

  const client =
    (await prisma.client.findFirst({ where: { phone1: "01000008877" } })) ??
    (await prisma.client.create({
      data: {
        name: "Screenshot Client",
        phone1: "01000008877",
        nationalId: "29801112223344",
      },
    }));

  const unitCode = "CSADDNOTE-DEMO";
  let unit = await prisma.unit.findFirst({ where: { unitCode } });
  if (!unit) {
    unit = await prisma.unit.create({
      data: {
        unitCode,
        projectId: project.id,
        clientId: client.id,
        agentId: csAgent.id,
      },
    });
  } else {
    unit = await prisma.unit.update({
      where: { id: unit.id },
      data: { agentId: csAgent.id },
    });
  }

  await prisma.ticket.deleteMany({ where: { unitId: unit.id } });
  await prisma.unitRequest.deleteMany({ where: { unitId: unit.id } });

  const callAwaiting = await prisma.ticket.create({
    data: {
      unitId: unit.id,
      notes: `${CALL_LOG_NOTE_MARKER}📞 Customer asked about installments`,
      category: "FEEDBACK_HISTORY",
      status: "PENDING",
      pendingParty: "NONE",
      agentId: community.id,
      createdById: community.id,
      createdAt: new Date("2026-11-20T09:00:00.000Z"),
    },
  });

  const callReplied = await prisma.ticket.create({
    data: {
      unitId: unit.id,
      notes: `${CALL_LOG_NOTE_MARKER}📞 Callback on handover schedule`,
      category: "FEEDBACK_HISTORY",
      status: "PENDING",
      pendingParty: "NONE",
      agentId: community.id,
      createdById: community.id,
      createdAt: new Date("2026-11-18T08:00:00.000Z"),
    },
  });

  await prisma.ticket.create({
    data: {
      unitId: unit.id,
      notes: "Confirmed handover date with client",
      category: "GENERAL",
      status: "PENDING",
      pendingParty: "NONE",
      noteKind: "CALL_LOG_REPLY",
      relatedCallTicketId: callReplied.id,
      agentId: csAgent.id,
      createdById: csAgent.id,
      createdAt: new Date("2026-11-18T10:00:00.000Z"),
    },
  });

  void callAwaiting;

  await prisma.ticket.create({
    data: {
      unitId: unit.id,
      notes: `${CALL_LOG_NOTE_MARKER}📞 No answer on installment follow-up`,
      category: "FEEDBACK_HISTORY",
      status: "PENDING",
      pendingParty: "NONE",
      noteKind: "OUTBOUND_CALL",
      outboundCallOutcome: "NO_ANSWER",
      agentId: csAgent.id,
      createdById: csAgent.id,
      createdAt: new Date("2026-11-19T14:00:00.000Z"),
    },
  });

  await prisma.ticket.create({
    data: {
      unitId: unit.id,
      notes: "Client promised partial payment next week",
      category: "GENERAL",
      status: "PENDING",
      pendingParty: "NONE",
      noteKind: "PAYMENTS",
      agentId: csAgent.id,
      createdById: csAgent.id,
      createdAt: new Date("2026-11-17T11:00:00.000Z"),
    },
  });

  await prisma.unitRequest.create({
    data: {
      unitId: unit.id,
      type: UnitRequestType.DOCUMENT_CORRECTION,
      status: UnitRequestStatus.PENDING,
      description: "Open legal request for screenshot",
      requestedById: csAgent.id,
      submittedAt: new Date(),
    },
  });

  console.log(`Unit ready: ${unitCode} (${unit.id})`);
  console.log("Login: demo-cs@test.local / " + TEST_PASSWORD);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());