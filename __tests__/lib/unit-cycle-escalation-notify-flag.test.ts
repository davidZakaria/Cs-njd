import { beforeEach, describe, expect, it, vi } from "vitest";

const notifyUserInboxTab = vi.fn();
const notifyRolesInboxTab = vi.fn();
const recordUnitCycleAuditEvent = vi.fn();

vi.mock("@/lib/notifications/inbox-delivery", () => ({
  notifyUserInboxTab: (...args: unknown[]) => notifyUserInboxTab(...args),
  notifyRolesInboxTab: (...args: unknown[]) => notifyRolesInboxTab(...args),
}));

vi.mock("@/lib/unit-cycle/audit", () => ({
  recordUnitCycleAuditEvent: (...args: unknown[]) =>
    recordUnitCycleAuditEvent(...args),
}));

vi.mock("@/lib/unit-cycle/queries", () => ({
  getOverdueStagesForManagement: vi.fn().mockResolvedValue([
    {
      unitCycleId: "cycle-1",
      unitId: "unit-1",
      unitCode: "GA-101",
      projectId: "proj-1",
      projectName: "Green Avenue",
      stageKey: "CONTRACT",
      daysOverdue: 3,
      assigneeUserId: "owner-1",
      ownerUserId: "owner-1",
      ownerRole: "LEGAL",
    },
  ]),
}));

vi.mock("@/env", () => ({
  env: { UNIT_CYCLE_OVERDUE_INBOX_NOTIFICATIONS: false },
}));

describe("unit cycle escalation inbox notifications flag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifyUserInboxTab.mockResolvedValue(true);
    notifyRolesInboxTab.mockResolvedValue(1);
    recordUnitCycleAuditEvent.mockResolvedValue(undefined);
  });

  it("skips inbox notifications but still records stage escalation audit", async () => {
    const stageUpdate = vi.fn();
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({ role: "LEGAL" }),
        findMany: vi.fn().mockResolvedValue([{ id: "mgmt-1" }]),
      },
      unitCycleStage: {
        findFirst: vi.fn().mockResolvedValue({ id: "stage-1" }),
        update: stageUpdate,
      },
    };

    const { runUnitCycleEscalationJob } = await import("@/lib/unit-cycle/escalation");
    const result = await runUnitCycleEscalationJob(prisma as never);

    expect(result.notified).toBe(0);
    expect(notifyUserInboxTab).not.toHaveBeenCalled();
    expect(notifyRolesInboxTab).not.toHaveBeenCalled();
    expect(stageUpdate).toHaveBeenCalled();
    expect(recordUnitCycleAuditEvent).toHaveBeenCalled();
  });
});