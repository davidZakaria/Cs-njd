import { auth } from "@/lib/auth";
import { resolveCsAgentScope } from "@/lib/auth/cs-agent-scope";
import { prisma } from "@/lib/prisma";
import { activeUnitWhere } from "@/lib/prisma";
import { getTranslations } from "next-intl/server";
import { getAssignableAgentUsers } from "@/lib/units/assignable-agents";
import { CsAgentPreviewBanner } from "@/components/layout/cs-agent-preview-banner";
import { UnitsTable } from "@/components/units/units-table";
import {
  isAdminUnitManager,
  isLimitedExportRole,
} from "@/lib/auth/unit-roles";
import { parseUnitsPageFilters } from "@/lib/units/units-filter-url";
import {
  mapUnitToDashboardRow,
  unitListContractWorkflowInclude,
} from "@/lib/units/unit-dashboard-filters";
import { formatPhoneForDisplay } from "@/lib/phone/display";
import { formatUnitOwnersDisplayName } from "@/lib/units/unit-request-search";

export default async function UnitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const t = await getTranslations("units");
  const filters = parseUnitsPageFilters(await searchParams);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const csScope =
    session?.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  const [units, staffUsers, projectRecords] = await Promise.all([
    prisma.unit.findMany({
      where: activeUnitWhere({}),
      // Only the columns the units table reads (list rows, search text, filters).
      // The old `include` loaded every column of project/client/agent/workflow
      // for all ~1k units on every visit.
      select: {
        id: true,
        unitCode: true,
        type: true,
        area: true,
        agentId: true,
        project: { select: { name: true } },
        client: { select: { name: true, phone1: true, nationalId: true } },
        agent: { select: { name: true } },
        contractWorkflow: {
          ...unitListContractWorkflowInclude,
          select: {
            handoverStatus: true,
            deliveryDate: true,
            signedProtocolStoredName: true,
            hasPaidFees: true,
            deletedAt: true,
          },
        },
        finishing: { select: { doorFees: true, aluminumFees: true } },
        unitClients: {
          where: { role: "CO_OWNER" },
          select: {
            role: true,
            client: {
              select: {
                name: true,
                phone1: true,
                nationalId: true,
                phones: { select: { phone: true } },
              },
            },
          },
        },
      },
      orderBy: [{ project: { name: "asc" } }, { unitCode: "asc" }],
    }),
    getAssignableAgentUsers(),
    prisma.project.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const rows = units.map((unit) => {
    const coOwnerNames = unit.unitClients.map((l) => l.client.name);
    const coOwnerPhones = unit.unitClients.flatMap((l) => [
      formatPhoneForDisplay(l.client.phone1),
      ...l.client.phones.map((p) => formatPhoneForDisplay(p.phone)),
    ]);
    const coOwnerNationalIds = unit.unitClients
      .map((l) => l.client.nationalId)
      .filter(Boolean) as string[];

    const dashboard = mapUnitToDashboardRow(unit);

    return {
      id: unit.id,
      unitCode: unit.unitCode,
      project: dashboard.project,
      client: formatUnitOwnersDisplayName({
        client: unit.client,
        unitClients: unit.unitClients,
      }),
      extraOwnerCount: undefined,
      searchText: [
        unit.unitCode,
        unit.client?.name,
        unit.client?.phone1
          ? formatPhoneForDisplay(unit.client.phone1)
          : undefined,
        unit.client?.nationalId,
        ...coOwnerNames,
        ...coOwnerPhones,
        ...coOwnerNationalIds,
      ]
        .filter(Boolean)
        .join(" "),
      type: unit.type,
      area: unit.area,
      agent: dashboard.agent,
      handoverStatus: dashboard.handoverStatus,
      deliveryDate: dashboard.deliveryDate,
      missingSignedProtocol: dashboard.missingSignedProtocol,
      feesOutstanding: dashboard.feesOutstanding,
      agentUnassigned: dashboard.agentUnassigned,
    };
  });

  const projects = [...new Set(rows.map((r) => r.project))].sort();
  const agents = staffUsers.map((user) => user.name);
  const statuses = [...new Set(rows.map((r) => r.handoverStatus))].sort();

  return (
    <div className="space-y-6">
      {csScope?.isPreview && csScope.previewSourceEmail ? (
        <CsAgentPreviewBanner previewSourceEmail={csScope.previewSourceEmail} />
      ) : null}
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <UnitsTable
        data={rows}
        projects={projects}
        agents={agents}
        statuses={statuses}
        defaultHandoverGroupFilter={filters.handover}
        defaultFilters={filters}
        filterTodayStartIso={todayStart.toISOString()}
        canExport={
          session?.user.role ? !isLimitedExportRole(session.user.role) : true
        }
        canCreateUnit={
          session?.user.role ? isAdminUnitManager(session.user.role) : false
        }
        createUnitProjects={projectRecords}
        createUnitAgents={staffUsers}
      />
    </div>
  );
}
