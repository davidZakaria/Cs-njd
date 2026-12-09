"use client";

import type { CellContext, ColumnDef, HeaderContext } from "@tanstack/react-table";
import { Pencil, X } from "lucide-react";
import { Link } from "@/i18n/navigation";

import { TicketAgentAssignForm } from "@/components/cases/ticket-agent-assign-form";
import { TicketStatusForm } from "@/components/cases/ticket-status-form";
import type { CaseRow } from "@/components/cases/cases-table";
import { isAwaitingResponseNote } from "@/lib/import/master-cases";
import { isFollowUpDue } from "@/lib/cases/follow-up-sprint";
import { isUnassignedAgentName } from "@/lib/filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { WaitingAgeBadge } from "@/components/work-age/waiting-age-badge";
import { useUnitDisplayFieldsLine } from "@/components/units/unit-display-fields-compact-line";
import type { SerializableUnitDisplayFields } from "@/lib/units/unit-display-fields";
import { ticketStatusTone } from "@/lib/ui/status-tone";
import { caseIsWaiting } from "@/lib/work-age/waiting-age";

export type CasesTableMeta = {
  locale: string;
  categoryLabels: Record<string, string>;
  canAssign: boolean;
  canUseManagementOverride: boolean;
  agents: Array<{ id: string; name: string }>;
  rowStatusItems: Record<string, string>;
  saveLabel: string;
  editLabel: string;
  cancelLabel: string;
  /** Ticket ids whose row is in edit mode (assign / status controls shown). */
  editingIds: ReadonlySet<string>;
  setRowEditing: (ticketId: string, editing: boolean) => void;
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

/**
 * Two lines, never truncated: project name, then the unit code on its own
 * line. The delivery / contract / finishing line lives in the tooltip.
 */
function CaseUnitLink({
  row,
  projectLabel,
  title,
}: {
  row: CaseRow;
  projectLabel: string;
  title: string;
}) {
  return (
    <Link
      prefetch={false}
      href={`/units/${row.unitId}`}
      className="block whitespace-normal break-words leading-tight hover:underline"
      title={title}
    >
      <span className="block font-medium">{projectLabel}</span>
      <span className="block text-xs text-muted-foreground tabular-nums">
        {row.unitCode}
      </span>
    </Link>
  );
}

function CaseUnitLinkWithDetails({
  row,
  fields,
  locale,
  projectLabel,
}: {
  row: CaseRow;
  fields: SerializableUnitDisplayFields;
  locale: string;
  projectLabel: string;
}) {
  const detail = useUnitDisplayFieldsLine(fields, locale);
  return (
    <CaseUnitLink
      row={row}
      projectLabel={projectLabel}
      title={`${projectLabel} · ${row.unitCode}\n${detail}`}
    />
  );
}

export function CasesUnitCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  const projectLabel = m.formatProject(row.original.project);
  return row.original.unitDisplayFields ? (
    <CaseUnitLinkWithDetails
      row={row.original}
      fields={row.original.unitDisplayFields}
      locale={m.locale}
      projectLabel={projectLabel}
    />
  ) : (
    <CaseUnitLink
      row={row.original}
      projectLabel={projectLabel}
      title={`${projectLabel} · ${row.original.unitCode}`}
    />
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
      className="max-w-md whitespace-normal line-clamp-2 text-[13px] leading-snug"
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
  if (m.canAssign && m.editingIds.has(row.original.id)) {
    return (
      <TicketAgentAssignForm
        ticketId={row.original.id}
        agentId={row.original.agentId}
        agentName={row.original.agent}
        agents={m.agents}
        assignLabel={m.assignLabel}
        unassignedLabel={m.unassignedLabel}
        formatStaffName={m.formatStaffName}
        onDone={() => m.setRowEditing(row.original.id, false)}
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
  const editing = m.editingIds.has(row.original.id);
  const waiting = caseIsWaiting(row.original.status) ? (
    <WaitingAgeBadge since={row.original.createdAt} />
  ) : null;
  return editing ? (
    <div className="flex flex-col gap-1">
      <TicketStatusForm
        ticketId={row.original.id}
        status={row.original.status}
        statusItems={m.rowStatusItems}
        saveLabel={m.saveLabel}
        canUseManagementOverride={m.canUseManagementOverride}
        onDone={() => m.setRowEditing(row.original.id, false)}
      />
      <div className="flex flex-wrap items-center gap-1">
        {waiting}
        <CasesStatusBadges row={row.original} m={m} />
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        title={m.editLabel}
        onClick={() => m.setRowEditing(row.original.id, true)}
        className="cursor-pointer rounded-full outline-none transition-[filter] hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:brightness-125"
      >
        <StatusPill tone={ticketStatusTone(row.original.status)}>
          {m.formatTicketStatus(row.original.status)}
        </StatusPill>
      </button>
      {waiting}
      <CasesStatusBadges row={row.original} m={m} />
    </div>
  );
}

function CasesStatusBadges({ row, m }: { row: CaseRow; m: CasesTableMeta }) {
  return (
    <>
      {row.pendingParty !== "NONE" ? (
        <Badge variant="secondary" className="w-fit text-xs">
          {m.formatPendingParty(row.pendingParty)}
        </Badge>
      ) : null}
      {isFollowUpDue(row.nextFollowUpDate) ? (
        <Badge variant="destructive" className="w-fit text-xs">
          {m.dueTodayLabel}
        </Badge>
      ) : null}
    </>
  );
}

export function CasesManageCell({ row, table }: CellContext<CaseRow, unknown>) {
  const m = meta({ table });
  const editing = m.editingIds.has(row.original.id);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={editing ? m.cancelLabel : m.editLabel}
      title={editing ? m.cancelLabel : m.editLabel}
      aria-pressed={editing}
      onClick={() => m.setRowEditing(row.original.id, !editing)}
    >
      {editing ? <X aria-hidden /> : <Pencil aria-hidden />}
    </Button>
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