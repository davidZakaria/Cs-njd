import { UnitClientRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  applyClientOwnerSplitPlan,
  type BulkOwnerSplitClient,
} from "@/lib/clients/apply-bulk-client-owner-split";
import {
  assessOwnerNameForCoOwnerMigration,
} from "@/lib/clients/co-owner-migration-assess";
import {
  buildClientOwnerSplitPlans,
  formatClientOwnerSplitPlans,
  type UnitRowForSplitMigration,
} from "@/lib/clients/split-co-owners-migration";

function unitRow(
  overrides: Partial<UnitRowForSplitMigration> & Pick<UnitRowForSplitMigration, "id" | "unitCode">
): UnitRowForSplitMigration {
  return {
    clientId: "c1",
    project: { name: "Fake Project A" },
    client: { id: "c1", name: "Sample Owner One / Sample Owner Two" },
    unitClients: [],
    ...overrides,
  };
}

describe("assessOwnerNameForCoOwnerMigration", () => {
  it("accepts normal two-part names", () => {
    expect(assessOwnerNameForCoOwnerMigration("Sample Owner One / Sample Owner Two").ok).toBe(
      true
    );
  });

  it("flags note markers and single-word parts", () => {
    expect(assessOwnerNameForCoOwnerMigration("أحمد علي / بولايه الطفل").ok).toBe(
      false
    );
    expect(assessOwnerNameForCoOwnerMigration("اسم كامل / انتظار").ok).toBe(false);
    expect(assessOwnerNameForCoOwnerMigration("أحمد / م.رضا").ok).toBe(false);
  });
});

describe("buildClientOwnerSplitPlans", () => {
  it("groups one client with two units across projects", () => {
    const units: UnitRowForSplitMigration[] = [
      unitRow({ id: "u1", unitCode: "FAKE-101", project: { name: "Project Alpha" } }),
      unitRow({ id: "u2", unitCode: "FAKE-202", project: { name: "Project Beta" } }),
    ];
    const plans = buildClientOwnerSplitPlans(units);
    expect(plans).toHaveLength(1);
    expect(plans[0]?.kind).toBe("split");
    if (plans[0]?.kind === "split") {
      expect(plans[0].units).toHaveLength(2);
      expect(plans[0].coOwnerNames).toEqual(["Sample Owner Two"]);
    }
  });

  it("marks note-like names as NEEDS_MANUAL_REVIEW", () => {
    const plans = buildClientOwnerSplitPlans([
      unitRow({
        id: "u1",
        unitCode: "FAKE-303",
        client: { id: "c1", name: "أحمد علي / مراجعه القانونيه" },
      }),
    ]);
    expect(plans[0]?.kind).toBe("needs_manual_review");
  });

  it("skips clients with slash but no primary units in input", () => {
    expect(buildClientOwnerSplitPlans([])).toEqual([]);
  });

  it("repairs second unit when primary name already renamed but co-owners exist on first unit", () => {
    const coClient = { id: "co-1", name: "Sample Owner Two" };
    const plans = buildClientOwnerSplitPlans([
      unitRow({
        id: "u1",
        unitCode: "FAKE-101",
        client: { id: "c1", name: "Sample Owner One" },
        unitClients: [{ role: UnitClientRole.CO_OWNER, position: 1, client: coClient }],
      }),
      unitRow({
        id: "u2",
        unitCode: "FAKE-202",
        client: { id: "c1", name: "Sample Owner One" },
        unitClients: [],
      }),
    ]);
    expect(plans[0]?.kind).toBe("split");
    if (plans[0]?.kind === "split") {
      expect(plans[0].coOwnerNames).toEqual(["Sample Owner Two"]);
      const u2 = plans[0].units.find((u) => u.unitId === "u2");
      expect(u2?.missingCoOwnerNames).toEqual(["Sample Owner Two"]);
    }
  });

  it("skips when all units already linked and name is split", () => {
    const coClient = { id: "co-1", name: "Sample Owner Two" };
    const plans = buildClientOwnerSplitPlans([
      unitRow({
        id: "u1",
        unitCode: "FAKE-101",
        client: { id: "c1", name: "Sample Owner One" },
        unitClients: [{ role: UnitClientRole.CO_OWNER, position: 1, client: coClient }],
      }),
      unitRow({
        id: "u2",
        unitCode: "FAKE-202",
        client: { id: "c1", name: "Sample Owner One" },
        unitClients: [{ role: UnitClientRole.CO_OWNER, position: 1, client: coClient }],
      }),
    ]);
    expect(plans[0]?.kind).toBe("skip");
  });
});

describe("applyClientOwnerSplitPlan", () => {
  it("reuses one co-owner client and links two units idempotently", async () => {
    const store = {
      clients: [
        { id: "c1", name: "Sample Owner One / Sample Owner Two", deletedAt: null },
      ],
      unitClients: [] as Array<{
        id: string;
        unitId: string;
        clientId: string;
        role: UnitClientRole;
        position: number;
      }>,
    };
    let clientSeq = 2;
    let linkSeq = 1;

    const tx = {
      client: {
        findMany: async () =>
          store.clients
            .filter((c) => !c.deletedAt)
            .map((c) => ({ id: c.id, name: c.name })),
        findUnique: async ({ where }: { where: { id: string } }) => {
          const row = store.clients.find((c) => c.id === where.id);
          return row ? { name: row.name } : null;
        },
        create: async ({ data }: { data: { name: string } }) => {
          const row = { id: `c${clientSeq++}`, name: data.name, deletedAt: null };
          store.clients.push(row);
          return row;
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { name: string };
        }) => {
          const row = store.clients.find((c) => c.id === where.id);
          if (row) row.name = data.name;
        },
      },
      unitClient: {
        findFirst: async ({
          where,
        }: {
          where: { unitId: string; clientId: string };
        }) =>
          store.unitClients.find(
            (l) => l.unitId === where.unitId && l.clientId === where.clientId
          ) ?? null,
        findMany: async ({
          where,
        }: {
          where: { unitId: string; role: UnitClientRole };
        }) =>
          store.unitClients
            .filter((l) => l.unitId === where.unitId && l.role === where.role)
            .map((l) => ({
              ...l,
              client: store.clients.find((c) => c.id === l.clientId)!,
            })),
        aggregate: async ({ where }: { where: { unitId: string } }) => ({
          _max: {
            position: Math.max(
              -1,
              ...store.unitClients
                .filter((l) => l.unitId === where.unitId)
                .map((l) => l.position)
            ),
          },
        }),
        create: async ({
          data,
        }: {
          data: {
            unitId: string;
            clientId: string;
            role: UnitClientRole;
            position: number;
          };
        }) => {
          const row = { id: `uc${linkSeq++}`, ...data };
          store.unitClients.push(row);
          return row;
        },
        update: async () => undefined,
      },
    };

    const plan = buildClientOwnerSplitPlans([
      unitRow({ id: "u1", unitCode: "FAKE-101" }),
      unitRow({ id: "u2", unitCode: "FAKE-202", project: { name: "Other" } }),
    ])[0];
    expect(plan?.kind).toBe("split");
    if (plan?.kind !== "split") return;

    const first = await applyClientOwnerSplitPlan(tx as unknown as BulkOwnerSplitClient, plan);
    expect(first.linksCreated).toBe(2);
    expect(store.clients.find((c) => c.id === "c1")?.name).toBe("Sample Owner One");
    const coOwners = store.clients.filter((c) => c.id !== "c1");
    expect(coOwners).toHaveLength(1);

    const second = await applyClientOwnerSplitPlan(tx as unknown as BulkOwnerSplitClient, plan);
    expect(second.linksCreated).toBe(0);
    expect(store.unitClients.filter((l) => l.role === UnitClientRole.CO_OWNER)).toHaveLength(2);
  });
});

describe("formatClientOwnerSplitPlans", () => {
  it("includes client decision and units", () => {
    const text = formatClientOwnerSplitPlans(
      buildClientOwnerSplitPlans([
        unitRow({ id: "u1", unitCode: "FAKE-101" }),
      ])
    );
    expect(text).toContain("Client c1: SPLIT");
    expect(text).toContain('[FAKE-101]');
  });
});