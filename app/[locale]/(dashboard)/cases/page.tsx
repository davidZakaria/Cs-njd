import { auth } from "@/lib/auth";
import {
  csAgentTicketScope,
  resolveCsAgentScope,
} from "@/lib/auth/cs-agent-scope";
import { prisma } from "@/lib/prisma";
import { activeTicketWhere } from "@/lib/prisma";
import { getTranslations } from "next-intl/server";
import { getAssignableAgentUsers } from "@/lib/units/assignable-agents";
import { splitCasesForManager, getEffectiveCaseAgent } from "@/lib/cases/ownership";
import { CasesTable, type CaseRow } from "@/components/cases/cases-table";
import { CsAgentPreviewBanner } from "@/components/layout/cs-agent-preview-banner";
import { canUseManagementOverride } from "@/lib/workflow/management-override";
import {
  isCasesFilterActive,
  parseCasesPageFilters,
} from "@/lib/cases/cases-filter-url";
import { entranceAnimationClass } from "@/lib/ui/premium-motion";
import { cn } from "@/lib/utils";
import { dedupeTimelineTickets } from "@/lib/cases/timeline-dedupe";
import {
  resolveUnitDisplayFields,
  serializeUnitDisplayFields,
} from "@/lib/units/unit-display-fields";

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const t = await getTranslations("cases");
  const isManager = session?.user.role === "MANAGEMENT";
  const filters = parseCasesPageFilters(await searchParams);
  const csScope =
    session?.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  const canOverride = session?.user
    ? canUseManagementOverride(session.user)
    : false;

  const ticketWhere = csScope
    ? activeTicketWhere(csAgentTicketScope(csScope))
    : activeTicketWhere({});

  const [tickets, agents] = await Promise.all([
    prisma.ticket.findMany({
      where: ticketWhere,
      // Only the columns the table (and dedupe/ownership helpers) read. The old
      // `include` pulled every column of the ticket, agent, unit, project,
      // client, workflow and finishing rows for ~3.5k tickets, which cost
      // several times more Prisma CPU than the query itself.
      select: {
        id: true,
        notes: true,
        category: true,
        status: true,
        pendingParty: true,
        nextFollowUpDate: true,
        createdAt: true,
        unitId: true,
        agentId: true,
        agent: { select: { name: true } },
        unit: {
          select: {
            unitCode: true,
            agentId: true,
            agent: { select: { name: true } },
            project: { select: { name: true } },
            client: { select: { name: true } },
            contractWorkflow: {
              select: {
                contractDate: true,
                deliveryDate: true,
                finalSaleContractDate: true,
                signedProtocolDate: true,
                deletedAt: true,
              },
            },
            finishing: { select: { finishingType: true, contractDate: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    getAssignableAgentUsers(),
  ]);

  const displayTickets = dedupeTimelineTickets(
    tickets.map((ticket) => ({ ...ticket, unitId: ticket.unitId }))
  );

  const rows: CaseRow[] = displayTickets.map((ticket) => {
    const effective = getEffectiveCaseAgent(
      ticket.agentId,
      ticket.agent?.name,
      ticket.unit.agentId,
      ticket.unit.agent?.name
    );

    return {
      id: ticket.id,
      notes: ticket.notes,
      category: ticket.category,
      status: ticket.status,
      pendingParty: ticket.pendingParty ?? "NONE",
      nextFollowUpDate: ticket.nextFollowUpDate?.toISOString() ?? "",
      createdAt: ticket.createdAt.toISOString(),
      unitId: ticket.unitId,
      unitCode: ticket.unit.unitCode,
      unitDisplayFields: serializeUnitDisplayFields(
        resolveUnitDisplayFields({
          contractWorkflow: ticket.unit.contractWorkflow,
          finishing: ticket.unit.finishing,
        })
      ),
      project: ticket.unit.project.name,
      client: ticket.unit.client?.name ?? "-",
      agentId: ticket.agentId,
      unitAgentId: ticket.unit.agentId,
      agent: ticket.agent?.name ?? "",
      effectiveAgentId: effective.id,
      effectiveAgent: effective.name,
    };
  });

  const canAssign =
    session?.user.role === "SUPER_ADMIN" || session?.user.role === "MANAGEMENT";

  if (isManager && session?.user.id) {
    const { mine, team } = splitCasesForManager(rows, session.user.id);
    const drillDownActive = isCasesFilterActive(filters);

    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("manager.pageSubtitle")}</p>
        </div>
        {drillDownActive ? (
          <CasesTable
            data={rows}
            agents={agents}
            canAssign={true}
            canUseManagementOverride={canOverride}
            defaultPageFilters={filters}
            viewerUserId={session.user.id}
          />
        ) : (
          <>
            <CasesTable
              data={team}
              agents={agents}
              canAssign={true}
              canUseManagementOverride={canOverride}
              defaultPageFilters={filters}
              viewerUserId={session.user.id}
              sectionTitle={t("manager.teamCases.title", { count: team.length })}
              sectionDescription={t("manager.teamCases.subtitle")}
            />
            <CasesTable
              data={mine}
              agents={agents}
              canAssign={false}
              canUseManagementOverride={canOverride}
              defaultCollapsed={true}
              defaultPageFilters={filters}
              viewerUserId={session.user.id}
              sectionTitle={t("manager.myCases.title", { count: mine.length })}
              sectionDescription={t("manager.myCases.subtitle")}
            />
          </>
        )}
      </div>
    );
  }

  const isCsAgent = session?.user.role === "CS_AGENT";
  const canExport = !isCsAgent;

  return (
    <div className="space-y-8">
      {csScope?.isPreview && csScope.previewSourceEmail ? (
        <CsAgentPreviewBanner previewSourceEmail={csScope.previewSourceEmail} />
      ) : null}
      <div className={cn(entranceAnimationClass, "animate-delay-75")}>
        <h1 className="font-heading text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <div className={cn(entranceAnimationClass, "animate-delay-150")}>
        <CasesTable
        data={rows}
        agents={agents}
        canAssign={canAssign}
        canUseManagementOverride={canOverride}
        canExport={canExport}
        defaultPageFilters={filters}
        viewerUserId={session?.user.id}
        sectionTitle={
          isCsAgent
            ? t("assignedToMe.title", { count: rows.length })
            : undefined
        }
        sectionDescription={isCsAgent ? t("assignedToMe.subtitle") : undefined}
        />
      </div>
    </div>
  );
}
