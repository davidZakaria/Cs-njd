"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Pencil,
  Phone,
  Plus,
  Trash2,
  PartyPopper,
} from "lucide-react";
import {
  createCsUnitNote,
  createTicket,
  deleteTicket,
  logCallQuickAction,
  updateTicketDetails,
  updateTicketStatus,
} from "@/lib/actions/crm";
import {
  CS_NOTE_KINDS,
  OUTBOUND_CALL_OUTCOMES,
  outboundOutcomeWantsRemindMe,
  type CsNoteKindPicker,
} from "@/lib/tickets/cs-note-kind";
import {
  buildCsNoteKindSelectItems,
  buildDepartmentModeLabels,
  buildOpenUnitRequestSelectItems,
  buildOutboundOutcomeSelectItems,
} from "@/lib/tickets/cs-add-note-ui-items";
import { CallLogReplyBadge } from "@/components/call-log/call-log-reply-badge";
import {
  CallLogCsActions,
  callLogCsActionsVisible,
} from "@/components/call-log/call-log-cs-actions";
import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import { useRouter } from "@/i18n/navigation";
import { useCrudToast } from "@/hooks/use-crud-toast";
import { useDomainLabels } from "@/hooks/use-domain-labels";
import { ResolveCaseModal } from "@/components/cases/resolve-case-modal";
import { ReopenCaseModal } from "@/components/cases/reopen-case-modal";
import type { SerializedResolutionContext } from "@/lib/workflow/resolution-checklist";
import { TICKET_CATEGORIES } from "@/lib/validations/ticket";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarDatePickerField } from "@/components/ui/calendar-date-picker-field";
import { cn } from "@/lib/utils";
import { formatDisplayDateTime } from "@/lib/format/datetime";
import { followUpDateToInputValue } from "@/lib/tickets/follow-up-date";

const WORKFLOW_STATUSES = ["PENDING", "ENGINEERING", "LEGAL"] as const;
const PENDING_PARTIES = [
  "NONE",
  "CLIENT",
  "ENGINEERING",
  "LEGAL",
  "FINANCE",
  "MANAGEMENT",
  "LOGISTICS",
  "CUSTOMER_SERVICE",
] as const;

type TimelineListFilter = "all" | "notes" | "calls";

type TicketRow = {
  id: string;
  notes: string;
  repliesToCallLogId?: string | null;
  category: string;
  categoryLabel: string;
  noteKind?: string | null;
  noteKindLabel?: string | null;
  callLogReply?: CallLogReplyInfo | null;
  statusLabel: string;
  status: string;
  pendingParty: string;
  pendingPartyLabel: string;
  nextFollowUpDate: string;
  agentLabel: string;
  createdAt: string;
  createdAtLabel: string;
  displayNotes: string;
  canEdit: boolean;
};

function DepartmentModeChoice({
  value,
  onChange,
  linkLabel,
  createLabel,
  disabled,
}: {
  value: "link" | "create";
  onChange: (mode: "link" | "create") => void;
  linkLabel: string;
  createLabel: string;
  disabled?: boolean;
}) {
  return (
    <div
      className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      role="radiogroup"
      aria-label={linkLabel}
    >
      <Button
        type="button"
        variant={value === "link" ? "default" : "outline"}
        className="h-auto min-h-9 whitespace-normal py-2 text-start"
        disabled={disabled}
        onClick={() => onChange("link")}
      >
        {linkLabel}
      </Button>
      <Button
        type="button"
        variant={value === "create" ? "default" : "outline"}
        className="h-auto min-h-9 whitespace-normal py-2 text-start"
        disabled={disabled}
        onClick={() => onChange("create")}
      >
        {createLabel}
      </Button>
    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function SelectWithHidden({
  name,
  value,
  onValueChange,
  items,
  disabled,
  triggerClassName,
}: {
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  items: Record<string, string>;
  disabled?: boolean;
  triggerClassName?: string;
}) {
  return (
    <>
      <input type="hidden" name={name} value={value} readOnly />
      <Select
        value={value}
        onValueChange={(next) => {
          if (next != null) onValueChange(next);
        }}
        items={items}
        disabled={disabled}
      >
        <SelectTrigger className={cn("h-9 bg-background", triggerClassName)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.keys(items).map((key) => (
            <SelectItem key={key} value={key}>
              {items[key]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

function WorkflowEditForm({
  ticket,
  statusItems,
  partyItems,
  categoryItems,
  canManageTickets,
  pending,
  locale,
  onSubmit,
  onCancel,
  onDelete,
}: {
  ticket: TicketRow;
  statusItems: Record<string, string>;
  partyItems: Record<string, string>;
  categoryItems: Record<string, string>;
  canManageTickets: boolean;
  pending: boolean;
  locale: string;
  onSubmit: (formData: FormData) => void | Promise<void>;
  onCancel: () => void;
  onDelete?: (ticketId: string) => void | Promise<void>;
}) {
  const t = useTranslations("units");
  const tCases = useTranslations("cases");
  const tCommon = useTranslations("common");
  const tWorkflow = useTranslations("workflow");
  const [status, setStatus] = useState(ticket.status);
  const [pendingParty, setPendingParty] = useState(ticket.pendingParty);
  const [category, setCategory] = useState(ticket.category);
  const [followUp, setFollowUp] = useState(
    followUpDateToInputValue(ticket.nextFollowUpDate)
  );

  async function handleDelete() {
    if (!onDelete || !window.confirm(t("deleteTicketConfirm"))) return;
    await onDelete(ticket.id);
  }

  return (
    <form
      action={onSubmit}
      className="mt-3 space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3"
    >
      <input type="hidden" name="id" value={ticket.id} />
      {ticket.status === "RESOLVED" ? (
        <input type="hidden" name="status" value="RESOLVED" readOnly />
      ) : null}

      {canManageTickets ? (
        <Field label={tCases("caseNotes")}>
          <Textarea
            name="notes"
            defaultValue={ticket.notes}
            rows={4}
            disabled={pending}
            required
            className="min-h-[5rem] resize-y bg-background"
          />
        </Field>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {canManageTickets ? (
          <Field label={tCases("category")}>
            <SelectWithHidden
              name="category"
              value={category}
              onValueChange={setCategory}
              items={categoryItems}
              disabled={pending}
            />
          </Field>
        ) : null}
        <Field label={tCases("status")}>
          {ticket.status === "RESOLVED" ? (
            <>
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                {statusItems.RESOLVED}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("reopenCaseHint")}
              </p>
            </>
          ) : (
            <SelectWithHidden
              name="status"
              value={status}
              onValueChange={setStatus}
              items={Object.fromEntries(
                WORKFLOW_STATUSES.map((s) => [s, statusItems[s]])
              )}
              disabled={pending}
            />
          )}
        </Field>
        <Field label={tWorkflow("pendingParty")}>
          <SelectWithHidden
            name="pendingParty"
            value={pendingParty}
            onValueChange={setPendingParty}
            items={partyItems}
            disabled={pending}
          />
        </Field>
        <CalendarDatePickerField
          id={`follow-up-${ticket.id}`}
          label={tWorkflow("nextFollowUpDate")}
          name="nextFollowUpDate"
          value={followUp}
          onChange={setFollowUp}
          disabled={pending}
          locale={locale}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/40 pt-3">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={onCancel}
        >
          {tCommon("cancel")}
        </Button>
        {canManageTickets && onDelete ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={pending}
            onClick={handleDelete}
          >
            <Trash2 className="size-3.5" />
            {tCommon("delete")}
          </Button>
        ) : null}
        <Button type="submit" size="sm" disabled={pending}>
          {tCommon("save")}
        </Button>
      </div>
    </form>
  );
}

function TicketCard({
  ticket,
  statusItems,
  pending,
  canManageTickets,
  canReplyToCallLogs,
  viewerUserId,
  viewerRole,
  onReplyToCall,
  workflowEditId,
  onStartWorkflowEdit,
  onCancelWorkflowEdit,
  partyItems,
  categoryItems,
  locale,
  inboundCallById,
  onSubmit,
  onDelete,
}: {
  ticket: TicketRow;
  statusItems: Record<string, string>;
  pending: boolean;
  canManageTickets: boolean;
  canReplyToCallLogs?: boolean;
  viewerUserId?: string;
  viewerRole?: string;
  onReplyToCall?: (callTicketId: string) => void;
  workflowEditId: string | null;
  onStartWorkflowEdit: () => void;
  onCancelWorkflowEdit: () => void;
  partyItems: Record<string, string>;
  categoryItems: Record<string, string>;
  locale: string;
  inboundCallById: Map<string, TicketRow>;
  onSubmit: (formData: FormData) => void | Promise<void>;
  onDelete: (ticketId: string) => void | Promise<void>;
}) {
  const tCommon = useTranslations("common");
  const tWorkflow = useTranslations("workflow");
  const tUnits = useTranslations("units");
  const hasCsNoteType = Boolean(ticket.noteKind ?? ticket.noteKindLabel);
  const isInboundCallLog =
    ticket.category === "FEEDBACK_HISTORY" && !hasCsNoteType;
  const repliedCall =
    ticket.repliesToCallLogId != null
      ? inboundCallById.get(ticket.repliesToCallLogId)
      : undefined;
  const isOutboundCallNote = ticket.noteKind === "OUTBOUND_CALL";
  const isCallLogStyled = isInboundCallLog || isOutboundCallNote;
  const isWorkflowEditing = workflowEditId === ticket.id;

  const followUpLabel = ticket.nextFollowUpDate
    ? formatDisplayDateTime(ticket.nextFollowUpDate, locale)
    : "";

  return (
    <article
      className={cn(
        "rounded-xl border p-4 shadow-sm",
        isCallLogStyled
          ? "border-sky-500/30 bg-sky-500/5 dark:bg-sky-950/20"
          : "border-border/70 bg-card/40"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isInboundCallLog ? (
            <Badge
              variant="outline"
              className="border-sky-500/40 font-normal text-sky-800 dark:text-sky-200"
            >
              {tUnits("timelineCallBadge")}
            </Badge>
          ) : ticket.noteKindLabel ? (
            <Badge
              variant="outline"
              className={cn(
                "font-normal",
                isOutboundCallNote && "border-sky-500/40"
              )}
            >
              {ticket.noteKindLabel}
            </Badge>
          ) : (
            <Badge variant="outline" className="font-normal">
              {ticket.categoryLabel}
            </Badge>
          )}
          {!hasCsNoteType && !isInboundCallLog ? (
            <>
              <Badge variant="secondary" className="font-normal">
                {ticket.statusLabel}
              </Badge>
              {ticket.pendingParty !== "NONE" ? (
                <Badge variant="outline" className="font-normal">
                  {ticket.pendingPartyLabel}
                </Badge>
              ) : null}
            </>
          ) : null}
        </div>
        <time
          className="text-xs text-muted-foreground"
          dateTime={ticket.createdAt}
          title={ticket.createdAtLabel}
        >
          {ticket.createdAtLabel}
        </time>
      </div>
      {isInboundCallLog && ticket.callLogReply ? (
        <div className="mt-2">
          <CallLogReplyBadge
            reply={ticket.callLogReply}
            locale={locale}
            waitingSince={ticket.createdAt}
          />
        </div>
      ) : null}

      {!isWorkflowEditing ? (
        <>
          {repliedCall ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {tUnits("csAddNote.replyLinkedToCall", {
                time: repliedCall.createdAtLabel,
              })}
            </p>
          ) : null}
          <p
            className={cn(
              "whitespace-pre-wrap text-sm leading-relaxed",
              repliedCall
                ? "ms-3 mt-1 border-s-2 border-sky-500/30 ps-3"
                : "mt-3"
            )}
            dir="auto"
          >
            {ticket.displayNotes}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{ticket.agentLabel}</span>
            {followUpLabel && !isCallLogStyled ? (
              <>
                <span aria-hidden>·</span>
                <span>
                  {tWorkflow("nextFollowUpDate")}: {followUpLabel}
                </span>
              </>
            ) : null}
          </div>
          {ticket.canEdit &&
          ticket.status !== "RESOLVED" &&
          (canManageTickets || !isInboundCallLog) ? (
            <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-border/40 pt-3">
              {canManageTickets ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={onStartWorkflowEdit}
                >
                  <Pencil className="size-3.5" />
                  {tCommon("edit")}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={onStartWorkflowEdit}
                >
                  {tUnits("updateWorkflow")}
                </Button>
              )}
            </div>
          ) : null}
          {isInboundCallLog &&
          ticket.callLogReply &&
          viewerUserId &&
          viewerRole &&
          callLogCsActionsVisible({
            reply: ticket.callLogReply,
            viewerId: viewerUserId,
            viewerRole,
            onReply:
              canReplyToCallLogs && onReplyToCall
                ? () => onReplyToCall(ticket.id)
                : undefined,
          }) ? (
            <div className="mt-3 border-t border-border/40 pt-3">
              <CallLogCsActions
                ticketId={ticket.id}
                reply={ticket.callLogReply}
                viewerId={viewerUserId}
                viewerRole={viewerRole}
                onReply={
                  canReplyToCallLogs && onReplyToCall
                    ? () => onReplyToCall(ticket.id)
                    : undefined
                }
              />
            </div>
          ) : null}
        </>
      ) : (
        <WorkflowEditForm
          ticket={ticket}
          statusItems={statusItems}
          partyItems={partyItems}
          categoryItems={categoryItems}
          canManageTickets={canManageTickets}
          pending={pending}
          locale={locale}
          onSubmit={onSubmit}
          onCancel={onCancelWorkflowEdit}
          onDelete={canManageTickets ? onDelete : undefined}
        />
      )}
    </article>
  );
}

export function UnitTimelineCrud({
  unitId,
  tickets,
  statusItems,
  timelineLabel,
  noTicketsLabel,
  addFeedbackLabel,
  notesPlaceholder,
  canManageTickets = false,
  canUseManagementOverride = false,
  canBypassGates = false,
  hasResolvedCase = false,
  activeTicketId = null,
  resolvedTicketId = null,
  gateContext,
  hideAddFeedback = false,
  canLogCall = true,
  canReplyToCallLogs = false,
  viewerUserId,
  viewerRole,
  openUnitRequestOptions = [],
}: {
  unitId: string;
  tickets: TicketRow[];
  statusItems: Record<string, string>;
  timelineLabel: string;
  noTicketsLabel: string;
  addFeedbackLabel: string;
  notesPlaceholder: string;
  canManageTickets?: boolean;
  canUseManagementOverride?: boolean;
  canBypassGates?: boolean;
  hasResolvedCase?: boolean;
  activeTicketId?: string | null;
  resolvedTicketId?: string | null;
  gateContext: SerializedResolutionContext;
  hideAddFeedback?: boolean;
  canLogCall?: boolean;
  canReplyToCallLogs?: boolean;
  viewerUserId?: string;
  viewerRole?: string;
  openUnitRequestOptions?: Array<{ id: string; label: string }>;
}) {
  const locale = useLocale();
  const router = useRouter();
  const tCases = useTranslations("cases");
  const tEnums = useTranslations("enums");
  const tCommon = useTranslations("common");
  const tActions = useTranslations("actions");
  const tWorkflow = useTranslations("workflow");
  const tResolution = useTranslations("resolutionModal");
  const tUnits = useTranslations("units");
  const labels = useDomainLabels();
  const { pending, notify, runAction } = useCrudToast();
  const [logCallOpen, setLogCallOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [callNotes, setCallNotes] = useState("📞 ");
  const [workflowEditId, setWorkflowEditId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<TimelineListFilter>("all");

  const [createStatus, setCreateStatus] = useState("PENDING");
  const [createParty, setCreateParty] = useState("NONE");
  const [createCategory, setCreateCategory] = useState("GENERAL");
  const [createFollowUp, setCreateFollowUp] = useState("");
  const [csDialogMode, setCsDialogMode] = useState<"add" | "reply">("add");
  const [csNoteKind, setCsNoteKind] =
    useState<CsNoteKindPicker | "CALL_LOG_REPLY">("GENERAL_FOLLOW_UP");
  const [csRelatedCallId, setCsRelatedCallId] = useState("");
  const [csLinkedRequestId, setCsLinkedRequestId] = useState("");
  const [csDepartmentMode, setCsDepartmentMode] = useState<"link" | "create">(
    "link"
  );
  const [csOutboundOutcome, setCsOutboundOutcome] = useState("");

  const useCsSimplifiedAddNote = !canManageTickets;

  const csNoteKindItems = useMemo(
    () =>
      buildCsNoteKindSelectItems((kind) =>
        tEnums(`ticketNoteKind.${kind}` as "ticketNoteKind.OUTBOUND_CALL")
      ),
    [tEnums]
  );

  const csOutboundOutcomeItems = useMemo(
    () =>
      buildOutboundOutcomeSelectItems((outcome) =>
        tEnums(`outboundCallOutcome.${outcome}` as "outboundCallOutcome.ANSWERED")
      ),
    [tEnums]
  );

  const csDepartmentModeLabels = useMemo(
    () =>
      buildDepartmentModeLabels(
        tUnits("csAddNote.departmentLinkExisting"),
        tUnits("csAddNote.departmentCreateNew")
      ),
    [tUnits]
  );

  const openUnitRequestItems = useMemo(
    () => buildOpenUnitRequestSelectItems(openUnitRequestOptions),
    [openUnitRequestOptions]
  );

  function resetCsNoteDialog() {
    setCsDialogMode("add");
    setCsNoteKind("GENERAL_FOLLOW_UP");
    setCsRelatedCallId("");
    setCsLinkedRequestId("");
    setCsDepartmentMode("link");
    setCsOutboundOutcome("");
    setCreateFollowUp("");
  }

  function openCallLogReply(callTicketId: string) {
    setCsDialogMode("reply");
    setCsNoteKind("CALL_LOG_REPLY");
    setCsRelatedCallId(callTicketId);
    setCsLinkedRequestId("");
    setCsDepartmentMode("link");
    setCsOutboundOutcome("");
    setCreateFollowUp("");
    setAddNoteOpen(true);
  }

  const showRemindMeField =
    csNoteKind === "OUTBOUND_CALL" &&
    outboundOutcomeWantsRemindMe(
      csOutboundOutcome as (typeof OUTBOUND_CALL_OUTCOMES)[number]
    );

  const partyItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const party of PENDING_PARTIES) {
      items[party] = labels.pendingParty(party);
    }
    return items;
  }, [labels]);

  const categoryItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const category of TICKET_CATEGORIES) {
      items[category] = labels.ticketCategory(category);
    }
    return items;
  }, [labels]);

  const inboundCallById = useMemo(() => {
    const map = new Map<string, TicketRow>();
    for (const row of tickets) {
      const hasCsNoteType = Boolean(row.noteKind ?? row.noteKindLabel);
      if (row.category === "FEEDBACK_HISTORY" && !hasCsNoteType) {
        map.set(row.id, row);
      }
    }
    return map;
  }, [tickets]);

  const replyTargetCall = csRelatedCallId
    ? inboundCallById.get(csRelatedCallId)
    : undefined;

  const filteredTickets = useMemo(() => {
    if (listFilter === "calls") {
      return tickets.filter((t) => t.category === "FEEDBACK_HISTORY");
    }
    if (listFilter === "notes") {
      return tickets.filter((t) => t.category !== "FEEDBACK_HISTORY");
    }
    return tickets;
  }, [tickets, listFilter]);

  async function handleCreate(formData: FormData) {
    notify(await createTicket(formData), "created");
    setAddNoteOpen(false);
    setCreateFollowUp("");
  }

  async function handleCsCreate(formData: FormData) {
    notify(await createCsUnitNote(formData), "created");
    setAddNoteOpen(false);
    resetCsNoteDialog();
  }

  function openNewDepartmentRequestForm() {
    setAddNoteOpen(false);
    resetCsNoteDialog();
    router.push(`/requests?unitId=${encodeURIComponent(unitId)}`);
  }

  async function handleUpdate(formData: FormData) {
    const result = canManageTickets
      ? await updateTicketDetails(formData)
      : await updateTicketStatus(formData);
    if (result.success) {
      setWorkflowEditId(null);
    }
    notify(result, "saved");
  }

  async function handleDelete(ticketId: string) {
    const result = await deleteTicket(ticketId);
    if (result.success) {
      setWorkflowEditId(null);
    }
    notify(result, "deleted");
  }

  function handleLogCall() {
    runAction(
      async () => {
        const result = await logCallQuickAction({
          unitId,
          notes: callNotes.trim(),
        });
        if (result.success) {
          const { notifyInboxLocalMutation } = await import(
            "@/lib/notifications/inbox-live-coordinator"
          );
          notifyInboxLocalMutation();
        }
        return result;
      },
      "created",
      tWorkflow("logCall")
    );
    setCallNotes("📞 ");
    setLogCallOpen(false);
  }

  const filterButtons: Array<{ key: TimelineListFilter; label: string }> = [
    { key: "all", label: tUnits("timelineFilterAll") },
    { key: "notes", label: tUnits("timelineFilterNotes") },
    { key: "calls", label: tUnits("timelineFilterCalls") },
  ];

  return (
    <Card className="shadow-sm">
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">{timelineLabel}</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {!hideAddFeedback ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                disabled={pending}
                onClick={() => {
                  resetCsNoteDialog();
                  setAddNoteOpen(true);
                }}
              >
                <Plus className="size-3.5" />
                {addFeedbackLabel}
              </Button>
            ) : null}
            {canLogCall ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                disabled={pending}
                onClick={() => setLogCallOpen(true)}
              >
                <Phone className="size-3.5" />
                {tWorkflow("logCallButton")}
              </Button>
            ) : null}
            {!hasResolvedCase ? (
              <ResolveCaseModal
                ticketId={activeTicketId}
                gateContext={gateContext}
                canUseManagementOverride={canUseManagementOverride}
                canBypassGates={canBypassGates}
                disabled={pending}
              />
            ) : canManageTickets ? (
              <ReopenCaseModal
                ticketId={resolvedTicketId}
                statusItems={statusItems}
                disabled={pending}
              />
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {filterButtons.map((chip) => (
            <Button
              key={chip.key}
              type="button"
              size="sm"
              variant={listFilter === chip.key ? "default" : "outline"}
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => setListFilter(chip.key)}
            >
              {chip.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {hideAddFeedback ? (
          <Alert className="border-emerald-600/40 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-50">
            <PartyPopper className="text-emerald-600" />
            <AlertDescription className="col-start-2 text-sm leading-relaxed text-emerald-900 dark:text-emerald-50">
              {tResolution("alreadyResolved")}
            </AlertDescription>
          </Alert>
        ) : null}
        {filteredTickets.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {noTicketsLabel}
          </p>
        )}
        {filteredTickets.map((ticket) => (
          <TicketCard
            key={ticket.id}
            ticket={ticket}
            statusItems={statusItems}
            pending={pending}
            canManageTickets={canManageTickets}
            canReplyToCallLogs={canReplyToCallLogs}
            viewerUserId={viewerUserId}
            viewerRole={viewerRole}
            onReplyToCall={openCallLogReply}
            workflowEditId={workflowEditId}
            onStartWorkflowEdit={() => setWorkflowEditId(ticket.id)}
            onCancelWorkflowEdit={() => setWorkflowEditId(null)}
            partyItems={partyItems}
            categoryItems={categoryItems}
            locale={locale}
            onSubmit={handleUpdate}
            inboundCallById={inboundCallById}
            onDelete={handleDelete}
          />
        ))}
      </CardContent>

      <Dialog
        open={addNoteOpen}
        onOpenChange={(open) => {
          setAddNoteOpen(open);
          if (!open) resetCsNoteDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {useCsSimplifiedAddNote && csDialogMode === "reply"
                ? tUnits("csAddNote.replyToCallTitle")
                : addFeedbackLabel}
            </DialogTitle>
          </DialogHeader>
          {useCsSimplifiedAddNote ? (
            csNoteKind === "DEPARTMENT_REQUEST" &&
            csDepartmentMode === "create" ? (
              <div className="space-y-4">
                <Field label={tUnits("csAddNote.whatIsThisAbout")}>
                  <Select
                    value={csNoteKind}
                    items={csNoteKindItems}
                    onValueChange={(value) => {
                      if (value) {
                        setCsNoteKind(value as CsNoteKindPicker);
                        setCsDepartmentMode("link");
                        setCsLinkedRequestId("");
                        setCsOutboundOutcome("");
                      }
                    }}
                    disabled={pending}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CS_NOTE_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {csNoteKindItems[kind]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={tUnits("csAddNote.departmentRequestTitle")}>
                  <DepartmentModeChoice
                    value={csDepartmentMode}
                    linkLabel={csDepartmentModeLabels.link}
                    createLabel={csDepartmentModeLabels.create}
                    disabled={pending}
                    onChange={setCsDepartmentMode}
                  />
                </Field>
                <p className="text-sm text-muted-foreground">
                  {tUnits("csAddNote.departmentCreateHint")}
                </p>
                <DialogFooter className="gap-2 sm:gap-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddNoteOpen(false)}
                    disabled={pending}
                  >
                    {tCommon("cancel")}
                  </Button>
                  <Button
                    type="button"
                    onClick={openNewDepartmentRequestForm}
                    disabled={pending}
                  >
                    {tUnits("csAddNote.openRequestForm")}
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <form action={handleCsCreate} className="space-y-3">
                <input type="hidden" name="unitId" value={unitId} />
                <input type="hidden" name="noteKind" value={csNoteKind} />
                {csDialogMode === "reply" ? (
                  <input
                    type="hidden"
                    name="repliesToCallLogId"
                    value={csRelatedCallId}
                  />
                ) : null}
                {csNoteKind === "DEPARTMENT_REQUEST" &&
                csDepartmentMode === "link" ? (
                  <input
                    type="hidden"
                    name="linkedUnitRequestId"
                    value={csLinkedRequestId}
                  />
                ) : null}
                {csDialogMode === "reply" ? (
                  <div className="space-y-2">
                    {replyTargetCall ? (
                      <blockquote className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-sm dark:bg-sky-950/20">
                        <p className="text-xs font-medium text-sky-900 dark:text-sky-100">
                          {tUnits("csAddNote.replyToCallQuoted", {
                            author: replyTargetCall.agentLabel,
                            time: replyTargetCall.createdAtLabel,
                          })}
                        </p>
                        <p
                          className="mt-1 line-clamp-3 text-muted-foreground"
                          dir="auto"
                        >
                          {replyTargetCall.displayNotes}
                        </p>
                      </blockquote>
                    ) : null}
                    <p className="text-sm text-muted-foreground">
                      {tUnits("csAddNote.replyToCallHint")}
                    </p>
                  </div>
                ) : (
                  <Field label={tUnits("csAddNote.whatIsThisAbout")}>
                    <Select
                      value={
                        csNoteKind === "CALL_LOG_REPLY"
                          ? "GENERAL_FOLLOW_UP"
                          : csNoteKind
                      }
                      items={csNoteKindItems}
                      onValueChange={(value) => {
                        if (value) {
                          setCsNoteKind(value as CsNoteKindPicker);
                          setCsLinkedRequestId("");
                          setCsOutboundOutcome("");
                          setCsDepartmentMode("link");
                        }
                      }}
                      disabled={pending}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CS_NOTE_KINDS.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {csNoteKindItems[kind]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {csNoteKind === "HANDOVER_FOLLOW_UP" ? (
                  <p className="text-sm text-muted-foreground">
                    {tUnits("csAddNote.handoverHint")}
                  </p>
                ) : null}
                {csNoteKind === "OUTBOUND_CALL" ? (
                  <>
                    <input
                      type="hidden"
                      name="outboundCallOutcome"
                      value={csOutboundOutcome}
                    />
                  <Field label={tUnits("csAddNote.callOutcome")}>
                    <Select
                      value={csOutboundOutcome}
                      items={csOutboundOutcomeItems}
                      onValueChange={(value) =>
                        setCsOutboundOutcome(value ?? "")
                      }
                      disabled={pending}
                      required
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={tUnits("csAddNote.callOutcomeRequired")}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {OUTBOUND_CALL_OUTCOMES.map((outcome) => (
                          <SelectItem key={outcome} value={outcome}>
                            {csOutboundOutcomeItems[outcome]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  </>
                ) : null}
                {csNoteKind === "DEPARTMENT_REQUEST" ? (
                  <>
                    <Field label={tUnits("csAddNote.departmentRequestTitle")}>
                      <DepartmentModeChoice
                        value={csDepartmentMode}
                        linkLabel={csDepartmentModeLabels.link}
                        createLabel={csDepartmentModeLabels.create}
                        disabled={pending}
                        onChange={(mode) => {
                          setCsDepartmentMode(mode);
                          setCsLinkedRequestId("");
                        }}
                      />
                    </Field>
                    {csDepartmentMode === "link" ? (
                      openUnitRequestOptions.length > 0 ? (
                        <Field
                          label={tUnits("csAddNote.selectDepartmentRequest")}
                        >
                          <Select
                            value={csLinkedRequestId}
                            items={openUnitRequestItems}
                            onValueChange={(value) =>
                              setCsLinkedRequestId(value ?? "")
                            }
                            disabled={pending}
                            required
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue
                                placeholder={tUnits(
                                  "csAddNote.chooseOpenRequest"
                                )}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {openUnitRequestOptions.map((row) => (
                                <SelectItem key={row.id} value={row.id}>
                                  {row.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {tUnits("csAddNote.noOpenRequests")}
                        </p>
                      )
                    ) : null}
                  </>
                ) : null}
                <Field label={tCases("caseNotes")}>
                  <Textarea
                    name="notes"
                    placeholder={notesPlaceholder}
                    required
                    disabled={pending}
                    rows={4}
                    className="min-h-[5rem] resize-y"
                  />
                </Field>
                {showRemindMeField ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                    <CalendarDatePickerField
                      id="create-follow-up-remind"
                      label={tUnits("csAddNote.remindMeOn")}
                      name="nextFollowUpDate"
                      value={createFollowUp}
                      onChange={setCreateFollowUp}
                      disabled={pending}
                      locale={locale}
                      placeholder={tUnits("csAddNote.pickFollowUpDate")}
                    />
                  </div>
                ) : csNoteKind !== "OUTBOUND_CALL" ? (
                  <CalendarDatePickerField
                    id="create-follow-up"
                    label={tWorkflow("nextFollowUpDate")}
                    name="nextFollowUpDate"
                    value={createFollowUp}
                    onChange={setCreateFollowUp}
                    disabled={pending}
                    locale={locale}
                  />
                ) : null}
                <DialogFooter className="gap-2 sm:gap-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddNoteOpen(false)}
                    disabled={pending}
                  >
                    {tCommon("cancel")}
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      pending ||
                      (csDialogMode === "reply" && !csRelatedCallId) ||
                      (csNoteKind === "OUTBOUND_CALL" && !csOutboundOutcome) ||
                      (csNoteKind === "DEPARTMENT_REQUEST" &&
                        csDepartmentMode === "link" &&
                        (!csLinkedRequestId ||
                          openUnitRequestOptions.length === 0))
                    }
                  >
                    {tCommon("save")}
                  </Button>
                </DialogFooter>
              </form>
            )
          ) : (
            <form action={handleCreate} className="space-y-3">
              <input type="hidden" name="unitId" value={unitId} />
              <input type="hidden" name="status" value={createStatus} readOnly />
              <Field label={tCases("caseNotes")}>
                <Textarea
                  name="notes"
                  placeholder={notesPlaceholder}
                  required
                  disabled={pending}
                  rows={4}
                  className="min-h-[5rem] resize-y"
                />
              </Field>
              <div className="grid gap-3">
                {canManageTickets ? (
                  <Field label={tCases("category")}>
                    <SelectWithHidden
                      name="category"
                      value={createCategory}
                      onValueChange={setCreateCategory}
                      items={categoryItems}
                      disabled={pending}
                    />
                  </Field>
                ) : null}
                <Field label={tCases("status")}>
                  <SelectWithHidden
                    name="status"
                    value={createStatus}
                    onValueChange={setCreateStatus}
                    items={Object.fromEntries(
                      WORKFLOW_STATUSES.map((s) => [s, statusItems[s]])
                    )}
                    disabled={pending}
                  />
                </Field>
                <Field label={tWorkflow("pendingParty")}>
                  <SelectWithHidden
                    name="pendingParty"
                    value={createParty}
                    onValueChange={setCreateParty}
                    items={partyItems}
                    disabled={pending}
                  />
                </Field>
                <CalendarDatePickerField
                  id="create-follow-up"
                  label={tWorkflow("nextFollowUpDate")}
                  name="nextFollowUpDate"
                  value={createFollowUp}
                  onChange={setCreateFollowUp}
                  disabled={pending}
                  locale={locale}
                />
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddNoteOpen(false)}
                  disabled={pending}
                >
                  {tCommon("cancel")}
                </Button>
                <Button type="submit" disabled={pending}>
                  {tCommon("save")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={logCallOpen} onOpenChange={setLogCallOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tWorkflow("logCall")}</DialogTitle>
          </DialogHeader>
          <Field label={tCases("caseNotes")}>
            <Textarea
              value={callNotes}
              onChange={(event) => setCallNotes(event.target.value)}
              rows={4}
              disabled={pending}
            />
          </Field>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLogCallOpen(false)}
              disabled={pending}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              onClick={handleLogCall}
              disabled={pending || !callNotes.trim()}
            >
              {tActions("logCallButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
