"use client";

import type { CellContext, ColumnDef, HeaderContext } from "@tanstack/react-table";
import { Link } from "@/i18n/navigation";

import { TicketAgentAssignForm } from "@/components/cases/ticket-agent-assign-form";
import { TicketStatusForm } from "@/components/cases/ticket-status-form";
import type { CaseRow } from "@/components/cases/cases-table";
import { isAwaitingResponseNote } from "@/lib/import/master-cases";
import { isFollowUpDue } from "@/lib/cases/follow-up-sprint";
import { isUnassignedAgentName } from "@/lib/filters";
import { Badge } from "@/components/ui/badge";
import { WaitingAgeBadge } from "@/components/work-age/waiting-age-badge";
import { UnitDisplayFieldsCompactLine } from "@/components/units/unit-display-fields-compact-line";
import { caseIsWaiting } from "@/lib/work-age/waiting-age";

export type CasesTableMeta = {
  locale: string;
  categoryLabels: Record<string, string>;
  canAssign: boolean;
  canUseManagementOverride: boolean;
  agents: Array<{ id: string; name: string }>;
  rowStatusItems: Record<string, string>;
  saveLabel: string;
  assignLabel: string;
  unassignedLabel: string;
  awaitingResponseLabel: string;
  dueTodayLabel: string;
  formatProject: (name: string) => string;
  formatStaffName: (name: string) => string;
  formatTicketStatus: (status: string) => string;
  formatPendingParty: (party: string) => string;
  headers: {
    unit: string;
    client: string;
    category: string;
    notes: string;
    agent: string;
    status: string;
    actions: string;
  };
};

function meta(ctx: { table: CellContext<CaseRow, unknown>["table"] }): CasesTableMeta {
  return ctx.table.options.meta as CasesTableMeta;
}

export function CasesUnitHeader({ table }: HeaderContext<CaseRow, unknown>) {
  return meta({ table }).headers.unit;
}

export function CasesUnitCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  return (
    <div className="max-w-[11rem] sm:max-w-[14rem]">
      <Link
        prefetch={false}
        href={`/units/${row.original.unitId}`}
        className="block truncate font-medium hover:underline"
        title={`${m.formatProject(row.original.project)} · ${row.original.unitCode}`}
      >
        {m.formatProject(row.original.project)} · {row.original.unitCode}
      </Link>
      {row.original.unitDisplayFields ? (
        <UnitDisplayFieldsCompactLine
          fields={row.original.unitDisplayFields}
          locale={m.locale}
          maxWidthClass="max-w-full"
        />
      ) : null}
    </div>
  );
}

export function CasesClientCell({ row }: CellContext<CaseRow, unknown>) {
  return (
    <span className="block max-w-[10rem] truncate" title={row.original.client}>
      {row.original.client}
    </span>
  );
}

export function CasesCategoryCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  return (
    <Badge variant="outline">
      {m.categoryLabels[row.original.category] ?? row.original.category}
    </Badge>
  );
}

export function CasesNotesCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  return (
    <p
      className="max-w-md whitespace-normal line-clamp-3 text-sm leading-snug"
      title={row.original.notes}
    >
      {isAwaitingResponseNote(row.original.notes) ? (
        <span className="text-amber-600 dark:text-amber-400">
          {m.awaitingResponseLabel}
        </span>
      ) : (
        row.original.notes
      )}
    </p>
  );
}

export function CasesAgentCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  if (m.canAssign) {
    return (
      <TicketAgentAssignForm
        ticketId={row.original.id}
        agentId={row.original.agentId}
        agentName={row.original.agent}
        agents={m.agents}
        assignLabel={m.assignLabel}
        unassignedLabel={m.unassignedLabel}
        formatStaffName={m.formatStaffName}
      />
    );
  }
  return (
    <span className="text-sm">
      {row.original.effectiveAgent
        ? m.formatStaffName(row.original.effectiveAgent)
        : m.unassignedLabel}
    </span>
  );
}

export function CasesStatusCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  return (
    <div className="flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-1.5 text-sm">
        {m.formatTicketStatus(row.original.status)}
        {caseIsWaiting(row.original.status) ? (
          <WaitingAgeBadge since={row.original.createdAt} />
        ) : null}
      </span>
      {row.original.pendingParty !== "NONE" ? (
        <Badge variant="secondary" className="w-fit text-xs">
          {m.formatPendingParty(row.original.pendingParty)}
        </Badge>
      ) : null}
      {isFollowUpDue(row.original.nextFollowUpDate) ? (
        <Badge variant="destructive" className="w-fit text-xs">
          {m.dueTodayLabel}
        </Badge>
      ) : null}
    </div>
  );
}

export function CasesManageCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  return (
    <div className="flex min-w-[12rem] flex-col gap-2 whitespace-normal">
      <TicketStatusForm
        ticketId={row.original.id}
        status={row.original.status}
        statusItems={m.rowStatusItems}
        saveLabel={m.saveLabel}
        canUseManagementOverride={m.canUseManagementOverride}
      />
    </div>
  );
}

/** Stable column definitions — cell components must stay module-level references. */
export const CASES_TABLE_COLUMNS: ColumnDef<CaseRow>[] = [
  {
    accessorKey: "unit",
    header: CasesUnitHeader,
    cell: CasesUnitCell,
  },
  {
    accessorKey: "client",
    header: ({ table }) => meta({ table }).headers.client,
    cell: CasesClientCell,
  },
  {
    accessorKey: "category",
    header: ({ table }) => meta({ table }).headers.category,
    cell: CasesCategoryCell,
  },
  {
    accessorKey: "notes",
    header: ({ table }) => meta({ table }).headers.notes,
    cell: CasesNotesCell,
  },
  {
    id: "agent",
    header: ({ table }) => meta({ table }).headers.agent,
    cell: CasesAgentCell,
  },
  {
    id: "status",
    header: ({ table }) => meta({ table }).headers.status,
    cell: CasesStatusCell,
  },
  {
    id: "manage",
    header: ({ table }) => meta({ table }).headers.actions,
    cell: CasesManageCell,
  },
];
