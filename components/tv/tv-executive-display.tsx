"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { NjdMark } from "@/components/brand/njd-mark";
import { TvBarChart } from "@/components/tv/tv-bar-chart";
import { TvMetricCard } from "@/components/tv/tv-metric-card";
import { useTvStatsPoll } from "@/components/tv/use-tv-stats-poll";
import type { TvDisplayStatsPayload } from "@/lib/tv/tv-stats-types";
import { cn } from "@/lib/utils";

const PANEL_ROTATION_MS = 25_000;
const PANELS = ["cases", "operations", "trends"] as const;

type TvExecutiveDisplayProps = {
  initialData: TvDisplayStatsPayload;
};

function formatClock(date: Date, locale: string) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function formatUpdatedAt(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function TvExecutiveDisplay({ initialData }: TvExecutiveDisplayProps) {
  const t = useTranslations("tv");
  const tApprover = useTranslations("enums.unitRequestApproverKind");
  const locale = useLocale();
  const { state } = useTvStatsPoll(initialData);
  const data = state.data ?? initialData;

  const [now, setNow] = useState(() => new Date());
  const [panelIndex, setPanelIndex] = useState(0);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    const rotate = window.setInterval(() => {
      setPanelIndex((prev) => (prev + 1) % PANELS.length);
    }, PANEL_ROTATION_MS);
    return () => window.clearInterval(rotate);
  }, []);

  const statusBars = useMemo(
    () => [
      { label: t("status.pending"), value: data.cases.byStatus.pending },
      { label: t("status.engineering"), value: data.cases.byStatus.engineering },
      { label: t("status.legal"), value: data.cases.byStatus.legal },
    ],
    [data.cases.byStatus, t]
  );

  const projectBars = useMemo(
    () =>
      data.cases.byProject.slice(0, 6).map((row) => ({
        label: row.project,
        value: row.openCount,
      })),
    [data.cases.byProject]
  );

  const requestBars = useMemo(
    () =>
      data.unitRequests.slice(0, 6).map((row) => ({
        label: tApprover(row.approverKind),
        value: row.pendingCount,
      })),
    [data.unitRequests, tApprover]
  );

  const trendBars = useMemo(
    () =>
      data.trend.map((point) => ({
        label: point.day,
        value: point.newCases,
        max: Math.max(point.newCases, point.resolvedCases),
      })),
    [data.trend]
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#060b14] text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 px-6 py-4 md:px-10 md:py-6">
        <div className="flex items-center gap-4">
          <NjdMark size={56} className="md:h-14 md:w-14" />
          <div>
            <p className="text-2xl font-semibold tracking-tight text-white md:text-3xl">
              {t("title")}
            </p>
            <p className="text-base text-slate-400 md:text-lg">{t("subtitle")}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 text-end">
          <p className="tabular-nums text-4xl font-semibold text-amber-300 md:text-5xl">
            {formatClock(now, locale)}
          </p>
          <p className="text-sm text-slate-400 md:text-base">
            {t("lastUpdated")}: {formatUpdatedAt(data.generatedAt, locale)}
            {state.isStale ? (
              <span className="ms-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-200">
                {t("stale")}
              </span>
            ) : null}
          </p>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-6 px-6 py-6 md:px-10 md:py-8">
        <div className={cn(panelIndex === 0 ? "flex flex-1 flex-col gap-5" : "hidden")}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <TvMetricCard label={t("metrics.openUnits")} value={data.cases.openUnits} accent="gold" />
            <TvMetricCard label={t("metrics.resolvedUnits")} value={data.cases.resolvedUnits} accent="emerald" />
            <TvMetricCard label={t("metrics.newToday")} value={data.cases.newToday} accent="sky" />
            <TvMetricCard label={t("metrics.newThisWeek")} value={data.cases.newThisWeek} accent="sky" />
          </div>
          <div className="grid flex-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
              <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
                {t("sections.openByStatus")}
              </h2>
              <TvBarChart rows={statusBars} />
            </section>
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
              <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
                {t("sections.sla")}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <TvMetricCard label={t("metrics.unassigned")} value={data.cases.unassignedOpenUnits} />
                <TvMetricCard label={t("metrics.pendingParty")} value={data.cases.pendingWithParty} />
                <TvMetricCard label={t("metrics.followUpDue")} value={data.portfolio.followUpDueToday} accent="rose" />
                <TvMetricCard label={t("metrics.followUpOverdue")} value={data.portfolio.followUpOverdue} accent="rose" />
                <TvMetricCard
                  label={t("metrics.callLogsAwaiting")}
                  value={data.callLogs.awaitingCsReply}
                  accent="gold"
                  className="sm:col-span-2"
                />
              </div>
            </section>
          </div>
        </div>

        <div className={cn(panelIndex === 1 ? "flex flex-1 flex-col gap-5" : "hidden")}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <TvMetricCard label={t("metrics.totalUnits")} value={data.portfolio.totalUnits} />
            <TvMetricCard label={t("metrics.delivered")} value={data.portfolio.deliveredUnits} accent="emerald" />
            <TvMetricCard label={t("metrics.deliveryOverdue")} value={data.portfolio.deliveryOverdue} accent="rose" />
            <TvMetricCard label={t("metrics.legalRisk")} value={data.portfolio.legalRiskUnits} accent="rose" />
          </div>
          <div className="grid flex-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
              <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
                {t("sections.requestsByDepartment")}
              </h2>
              <TvBarChart rows={requestBars} />
            </section>
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
              <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
                {t("sections.openByProject")}
              </h2>
              <TvBarChart rows={projectBars} />
              <p className="mt-6 text-lg text-slate-400">
                {t("metrics.overdueCycleStages")}:{" "}
                <span className="tabular-nums text-3xl font-semibold text-amber-200">
                  {data.portfolio.overdueUnitCycleStages}
                </span>
              </p>
            </section>
          </div>
        </div>

        <div className={cn(panelIndex === 2 ? "flex flex-1 flex-col gap-5" : "hidden")}>
          <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
            <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
              {t("sections.weeklyTrend")}
            </h2>
            <TvBarChart rows={trendBars} />
            <p className="mt-4 text-base text-slate-400">{t("trendHint")}</p>
          </section>
          {data.agentLeaderboard && data.agentLeaderboard.length > 0 ? (
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
              <h2 className="mb-4 text-2xl font-semibold text-white md:text-3xl">
                {t("sections.leaderboard")}
              </h2>
              <TvBarChart
                rows={data.agentLeaderboard.map((row) => ({
                  label: row.name,
                  value: row.resolvedThisMonth,
                }))}
              />
            </section>
          ) : null}
        </div>
      </main>

      <footer className="flex items-center justify-center gap-3 border-t border-slate-800/80 py-4">
        {PANELS.map((panel, index) => (
          <span
            key={panel}
            className={cn(
              "h-2.5 w-10 rounded-full transition-colors",
              index === panelIndex ? "bg-amber-400" : "bg-slate-700"
            )}
            aria-hidden
          />
        ))}
      </footer>
    </div>
  );
}