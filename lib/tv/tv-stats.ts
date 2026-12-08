import { endOfDay, startOfDay, subDays } from "date-fns";

import type { ExecutiveCaseRow } from "@/lib/cases/executive-dashboard";
import { OPEN_TICKET_STATUSES } from "@/lib/cases/workflow";
import {
  computeResolvedStats,
  countUniqueUnits,
} from "@/lib/executive/executive-stats";
import { computeOpenWorkPrimaryStatusBreakdown } from "@/lib/executive/open-work-status";
import { getExecutivePortfolioMetrics } from "@/lib/executive/portfolio-analytics";
import { tvAgentLeaderboardEnabled } from "@/lib/auth/display-session";
import { getAgentKPIs, getDefaultKpiPeriod } from "@/lib/cases/kpis";
import { sortAgentsForLeaderboard } from "@/lib/cases/kpi-types";
import { countCallLogsAwaitingCsReply } from "@/lib/tv/call-log-awaiting-count";
import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";
import { getOverdueStagesForManagement } from "@/lib/unit-cycle/queries";
import { prisma, activeTicketWhere } from "@/lib/prisma";

function toAggregateCaseRow(ticket: {
  id: string;
  unitId: string;
  category: string;
  status: string;
  pendingParty: string | null;
  agentId: string | null;
  unit: {
    agentId: string | null;
    project: { name: string };
  };
}): ExecutiveCaseRow {
  return {
    id: ticket.id,
    unitId: ticket.unitId,
    unitCode: "",
    project: ticket.unit.project.name,
    client: "",
    notes: "",
    category: ticket.category,
    status: ticket.status,
    pendingParty: ticket.pendingParty ?? "NONE",
    agentId: ticket.agentId,
    agentName: "",
    unitAgentId: ticket.unit.agentId,
    isMine: false,
  };
}

function computeCategoryBreakdown(rows: ExecutiveCaseRow[]) {
  return {
    legal: countUniqueUnits(
      rows,
      (row) => row.status === "LEGAL" || row.category === "LEGAL"
    ),
    engineering: countUniqueUnits(
      rows,
      (row) => row.status === "ENGINEERING"
    ),
    customerService: countUniqueUnits(
      rows,
      (row) => row.category === "CUSTOMER_SERVICE"
    ),
    feedbackHistory: countUniqueUnits(
      rows,
      (row) => row.category === "FEEDBACK_HISTORY"
    ),
    general: countUniqueUnits(rows, (row) => row.category === "GENERAL"),
  };
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function getTvDisplayStats(): Promise<TvDisplayStatsPayload> {
  const now = new Date();
  const todayStart = startOfDay(now);
  const weekStart = startOfDay(subDays(now, 6));
  const trendStart = startOfDay(subDays(now, 6));

  const openTicketSelect = {
    id: true,
    unitId: true,
    category: true,
    status: true,
    pendingParty: true,
    agentId: true,
    createdAt: true,
    resolvedAt: true,
    unit: {
      select: {
        agentId: true,
        project: { select: { name: true } },
      },
    },
  } as const;

  const [
    openTickets,
    resolvedTickets,
    newTodayTickets,
    newWeekTickets,
    trendTickets,
    portfolio,
    callLogsAwaiting,
    unitRequestGroups,
    overdueStages,
  ] = await Promise.all([
    prisma.ticket.findMany({
      where: activeTicketWhere({ status: { in: OPEN_TICKET_STATUSES } }),
      select: openTicketSelect,
    }),
    prisma.ticket.findMany({
      where: activeTicketWhere({ status: "RESOLVED" }),
      select: openTicketSelect,
    }),
    prisma.ticket.findMany({
      where: activeTicketWhere({
        createdAt: { gte: todayStart, lte: endOfDay(now) },
      }),
      select: { id: true, unitId: true },
    }),
    prisma.ticket.findMany({
      where: activeTicketWhere({
        createdAt: { gte: weekStart, lte: endOfDay(now) },
      }),
      select: { id: true, unitId: true },
    }),
    prisma.ticket.findMany({
      where: activeTicketWhere({
        OR: [
          { createdAt: { gte: trendStart } },
          { resolvedAt: { gte: trendStart } },
        ],
      }),
      select: {
        id: true,
        createdAt: true,
        resolvedAt: true,
        status: true,
      },
    }),
    getExecutivePortfolioMetrics(),
    countCallLogsAwaitingCsReply(),
    prisma.unitRequest.groupBy({
      by: ["currentApproverKind"],
      where: {
        status: "PENDING",
        deletedAt: null,
        currentApproverKind: { not: null },
      },
      _count: { _all: true },
    }),
    getOverdueStagesForManagement(prisma, 500),
  ]);

  const openRows = openTickets.map(toAggregateCaseRow);
  const resolvedRows = resolvedTickets.map(toAggregateCaseRow);
  const statusBreakdown = computeOpenWorkPrimaryStatusBreakdown(openRows);
  const categoryBreakdown = computeCategoryBreakdown(openRows);
  const resolvedStats = computeResolvedStats(resolvedRows);

  const projectNames = [...new Set(openRows.map((row) => row.project))];
  const byProject = projectNames
    .map((project) => ({
      project,
      openCount: countUniqueUnits(
        openRows,
        (row) => row.project === project
      ),
    }))
    .sort((a, b) => b.openCount - a.openCount);

  const trendDays: string[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    trendDays.push(formatDayKey(startOfDay(subDays(now, i))));
  }
  const trendMap = new Map(
    trendDays.map((day) => [day, { day, newCases: 0, resolvedCases: 0 }])
  );
  for (const ticket of trendTickets) {
    const createdKey = formatDayKey(ticket.createdAt);
    if (trendMap.has(createdKey)) {
      trendMap.get(createdKey)!.newCases += 1;
    }
    if (ticket.status === "RESOLVED" && ticket.resolvedAt) {
      const resolvedKey = formatDayKey(ticket.resolvedAt);
      if (trendMap.has(resolvedKey)) {
        trendMap.get(resolvedKey)!.resolvedCases += 1;
      }
    }
  }

  const payload: TvDisplayStatsPayload = {
    generatedAt: now.toISOString(),
    cases: {
      openUnits: countUniqueUnits(openRows),
      resolvedUnits: resolvedStats.resolvedTotal,
      unassignedOpenUnits: countUniqueUnits(
        openRows,
        (row) => !row.agentId && !row.unitAgentId
      ),
      byStatus: {
        pending: statusBreakdown.PENDING,
        engineering: statusBreakdown.ENGINEERING,
        legal: statusBreakdown.LEGAL,
      },
      byCategory: categoryBreakdown,
      newToday: new Set(newTodayTickets.map((t) => t.unitId)).size,
      newThisWeek: new Set(newWeekTickets.map((t) => t.unitId)).size,
      pendingWithParty: countUniqueUnits(
        openRows,
        (row) => row.pendingParty !== "NONE"
      ),
      byProject,
    },
    portfolio: {
      totalUnits: portfolio.totalUnits,
      deliveredUnits: portfolio.deliveredUnits,
      deliveryOverdue: portfolio.deliveryOverdue,
      legalRiskUnits: portfolio.legalRiskUnits,
      followUpDueToday: portfolio.followUpDueToday,
      followUpOverdue: portfolio.followUpOverdue,
      overdueUnitCycleStages: overdueStages.length,
    },
    callLogs: {
      awaitingCsReply: callLogsAwaiting,
    },
    unitRequests: unitRequestGroups
      .filter((row) => row.currentApproverKind != null)
      .map((row) => ({
        approverKind: row.currentApproverKind!,
        pendingCount: row._count._all,
      }))
      .sort((a, b) => b.pendingCount - a.pendingCount),
    trend: [...trendMap.values()],
  };

  if (tvAgentLeaderboardEnabled()) {
    const { startDate, endDate } = getDefaultKpiPeriod(now);
    const kpis = await getAgentKPIs(startDate, endDate);
    payload.agentLeaderboard = sortAgentsForLeaderboard(kpis)
      .slice(0, 8)
      .map((row) => ({
        name: row.agentName,
        resolvedThisMonth: row.resolvedCount,
      }));
  }

  return payload;
}