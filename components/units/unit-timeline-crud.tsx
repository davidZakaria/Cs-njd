"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Pencil, Phone, Plus, Trash2, PartyPopper } from "lucide-react";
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
  CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST,
  type CsNoteKindUi,
} from "@/lib/tickets/cs-note-kind";

type CsAddNotePickerValue =
  | CsNoteKindUi
  | typeof CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST;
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
  category: string;
  categoryLabel: string;
  noteKindLabel?: string | null;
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
  workflowEditId,
  onStartWorkflowEdit,
  onCancelWorkflowEdit,
  partyItems,
  categoryItems,
  locale,
  onSubmit,
  onDelete,
}: {
  ticket: TicketRow;
  statusItems: Record<string, string>;
  pending: boolean;
  canManageTickets: boolean;
  workflowEditId: string | null;
  onStartWorkflowEdit: () => void;
  onCancelWorkflowEdit: () => void;
  partyItems: Record<string, string>;
  categoryItems: Record<string, string>;
  locale: string;
  onSubmit: (formData: FormData) => void | Promise<void>;
  onDelete: (ticketId: string) => void | Promise<void>;
}) {
  const tCommon = useTranslations("common");
  const tWorkflow = useTranslations("workflow");
  const tUnits = useTranslations("units");
  const isCallLog = ticket.category === "FEEDBACK_HISTORY";
  const isWorkflowEditing = workflowEditId === ticket.id;

  const followUpLabel = ticket.nextFollowUpDate
    ? formatDisplayDateTime(ticket.nextFollowUpDate, locale)
    : "";

  return (
    <article
      className={cn(
        "rounded-xl border p-4 shadow-sm",
        isCallLog
          ? "border-sky-500/30 bg-sky-500/5 dark:bg-sky-950/20"
          : "border-border/70 bg-card/40"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {ticket.noteKindLabel ? (
            <Badge variant="outline" className="font-normal">
              {ticket.noteKindLabel}
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className={cn("font-normal", isCallLog && "border-sky-500/40")}
            >
              {ticket.categoryLabel}
            </Badge>
          )}
          {!isCallLog ? (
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
          ) : (
            <Badge
              variant="outline"
              className="border-sky-500/40 font-normal text-sky-800 dark:text-sky-200"
            >
              {tUnits("timelineCallBadge")}
            </Badge>
          )}
        </div>
        <time
          className="text-xs text-muted-foreground"
          dateTime={ticket.createdAt}
          title={ticket.createdAtLabel}
        >
          {ticket.createdAtLabel}
        </time>
      </div>

      {!isWorkflowEditing ? (
        <>
          <p
            className="mt-3 whitespace-pre-wrap text-sm leading-relaxed"
            dir="auto"
          >
            {ticket.displayNotes}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{ticket.agentLabel}</span>
            {followUpLabel && !isCallLog ? (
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
          (canManageTickets || !isCallLog) ? (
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
  callLogPickerOptions = [],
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
  callLogPickerOptions?: Array<{ id: string; label: string }>;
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
  const [csNoteKind, setCsNoteKind] =
    useState<CsAddNotePickerValue>("GENERAL_FOLLOW_UP");
  const [csRelatedCallId, setCsRelatedCallId] = useState("");
  const [csLinkedRequestId, setCsLinkedRequestId] = useState("");

  const useCsSimplifiedAddNote = !canManageTickets;

  const csNoteKindItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const kind of CS_NOTE_KINDS) {
      items[kind] = tEnums(`ticketNoteKind.${kind}`);
    }
    items[CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST] = tEnums(
      `ticketNoteKind.${CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST}`
    );
    return items;
  }, [tEnums]);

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
    setCreateFollowUp("");
    setCsRelatedCallId("");
    setCsLinkedRequestId("");
    setCsNoteKind("GENERAL_FOLLOW_UP");
  }

  function openNewDepartmentRequestForm() {
    setAddNoteOpen(false);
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
      () =>
        logCallQuickAction({
          unitId,
          notes: callNotes.trim(),
        }),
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
                onClick={() => setAddNoteOpen(true)}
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
                {tWorkflow("logCall")}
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
            workflowEditId={workflowEditId}
            onStartWorkflowEdit={() => setWorkflowEditId(ticket.id)}
            onCancelWorkflowEdit={() => setWorkflowEditId(null)}
            partyItems={partyItems}
            categoryItems={categoryItems}
            locale={locale}
            onSubmit={handleUpdate}
            onDelete={handleDelete}
          />
        ))}
      </CardContent>

      <Dialog open={addNoteOpen} onOpenChange={setAddNoteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{addFeedbackLabel}</DialogTitle>
          </DialogHeader>
          {useCsSimplifiedAddNote ? (
            csNoteKind === CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST ? (
              <div className="space-y-4">
                <Field label={tUnits("csAddNote.whatIsThisAbout")}>
                  <Select
                    value={csNoteKind}
                    onValueChange={(value) => {
                      if (value) setCsNoteKind(value as CsAddNotePickerValue);
                    }}
                    disabled={pending}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(csNoteKindItems).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <p className="text-sm text-muted-foreground">
                  {tUnits("csAddNote.newRequestHint")}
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
                {csNoteKind === "CALL_LOG_REPLY" ? (
                  <input
                    type="hidden"
                    name="relatedCallTicketId"
                    value={csRelatedCallId}
                  />
                ) : null}
                {csNoteKind === "CHASE_DEPARTMENT_REQUEST" ? (
                  <input
                    type="hidden"
                    name="linkedUnitRequestId"
                    value={csLinkedRequestId}
                  />
                ) : null}
                <Field label={tUnits("csAddNote.whatIsThisAbout")}>
                  <Select
                    value={csNoteKind}
                    onValueChange={(value) => {
                      if (value) {
                        setCsNoteKind(value as CsAddNotePickerValue);
                        setCsRelatedCallId("");
                        setCsLinkedRequestId("");
                      }
                    }}
                    disabled={pending}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CS_NOTE_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {csNoteKindItems[kind]}
                        </SelectItem>
                      ))}
                      <SelectItem value={CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST}>
                        {
                          csNoteKindItems[CS_NOTE_KIND_NEW_DEPARTMENT_REQUEST]
                        }
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {csNoteKind === "CALL_LOG_REPLY" ? (
                  callLogPickerOptions.length > 0 ? (
                    <Field label={tUnits("csAddNote.selectCallLog")}>
                      <Select
                        value={csRelatedCallId}
                        onValueChange={(value) =>
                          setCsRelatedCallId(value ?? "")
                        }
                        disabled={pending}
                        required
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={tUnits("csAddNote.selectCallLog")}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {callLogPickerOptions.map((row) => (
                            <SelectItem key={row.id} value={row.id}>
                              {row.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {tUnits("csAddNote.noCallLogs")}
                    </p>
                  )
                ) : null}
                {csNoteKind === "CHASE_DEPARTMENT_REQUEST" ? (
                  openUnitRequestOptions.length > 0 ? (
                    <Field label={tUnits("csAddNote.selectDepartmentRequest")}>
                      <Select
                        value={csLinkedRequestId}
                        onValueChange={(value) =>
                          setCsLinkedRequestId(value ?? "")
                        }
                        disabled={pending}
                        required
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={tUnits(
                              "csAddNote.selectDepartmentRequest"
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
                <CalendarDatePickerField
                  id="create-follow-up"
                  label={tWorkflow("nextFollowUpDate")}
                  name="nextFollowUpDate"
                  value={createFollowUp}
                  onChange={setCreateFollowUp}
                  disabled={pending}
                  locale={locale}
                />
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
                      (csNoteKind === "CALL_LOG_REPLY" &&
                        (!csRelatedCallId || callLogPickerOptions.length === 0)) ||
                      (csNoteKind === "CHASE_DEPARTMENT_REQUEST" &&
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
              {tActions("logCall")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}