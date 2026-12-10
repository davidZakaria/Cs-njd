import { auth } from "@/lib/auth";
import { isCommunityManagedProject } from "@/lib/auth/community-project-scope";
import { resolveCsAgentScope } from "@/lib/auth/cs-agent-scope";
import { prisma, notDeleted } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  UnitProfileTabs,
  type UnitProfileTab,
} from "@/components/units/unit-profile-tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UnitTimelineCrud } from "@/components/units/unit-timeline-crud";
import { UnitLegalHandoverForm } from "@/components/units/unit-legal-handover-form";
import { UnitFinishingForm } from "@/components/units/unit-finishing-form";
import { UnitOwnersTab } from "@/components/units/unit-owners-tab";
import { PrintProtocolButton } from "@/components/units/print-protocol-button";
import { UnitSwapDialog } from "@/components/units/unit-swap-dialog";
import { UnitContractUpdateFlags } from "@/components/units/unit-contract-update-flags";
import { SignedProtocolUpload } from "@/components/units/signed-protocol-upload";
import { UnitDocumentUpload } from "@/components/units/unit-document-upload";
import { LegalBlockBanner } from "@/components/units/legal-block-banner";
import { CsAgentPreviewBanner } from "@/components/layout/cs-agent-preview-banner";
import { resolveSignedProtocolAccess } from "@/lib/auth/signed-protocol-access";
import {
  callLogNotesSnippetForInbox,
  formatCallLogNotesForDisplay,
} from "@/lib/calls/call-log-notes";
import { isCallLogTicketRow } from "@/lib/tickets/cs-note-kind";
import { computeCallLogReplyMapForUnit } from "@/lib/notifications/call-log-reply-unit";
import type { UnitTicketReplyRow } from "@/lib/notifications/call-log-reply";
import { roleShowsCallLogReplyOnUnitTimeline } from "@/lib/notifications/call-log-reply-types";
import { UnitRequestStatus } from "@prisma/client";
import { isAwaitingResponseNote } from "@/lib/import/master-cases";
import { getDomainLabels } from "@/lib/i18n/domain-labels";
import { getWhatsAppTemplateSetting } from "@/lib/system/settings-store";
import { canUseManagementOverride } from "@/lib/workflow/management-override";
import { canManageUnitTickets } from "@/lib/auth/unit-ticket-access";
import {
  isAdminUnitManager,
  isCsAgentRole,
  isOperationsRole,
  resolveUnitClientEditMode,
} from "@/lib/auth/unit-roles";
import {
  canCreateOrUpdateCaseOnUnit,
  canEditFinishingFinancialsOnUnit,
  canEditLegalHandoverOnUnit,
  canEditCsHandoverChecklist,
  canEditOperationsArchiveFilingOnUnit,
  canAddUnitCoOwner,
  canManageUnitCoOwners,
  canSwapUnitClient,
  canUploadClientNationalIdScan,
  canManageClientNationalIdFile,
  canLogCallOnUnit,
  canApproveEngineeringSiteVisitOnUnit,
  canUseUnitEngineeringApprovalsPanel,
  isCsAgentAssignedToUnit,
} from "@/lib/auth/role-permissions";
import { listUnitEngineeringApprovalHistory } from "@/lib/workflow/engineering-approval-log";
import { UnitEngineeringApprovalsPanel } from "@/components/units/unit-engineering-approvals-panel";
import { listUnitRequestsForUnit } from "@/lib/actions/unit-requests";
import { UnitRequestsPanel } from "@/components/units/unit-requests-panel";
import {
  canAccessCsPortfolioDocuments,
  canManageCsPortfolioDocumentFiles,
} from "@/lib/auth/cs-portfolio-document-access";
import { orderedUnitOwners } from "@/lib/units/unit-owners";
import { getAssignableAgentUsers } from "@/lib/units/assignable-agents";
import type { SerializedResolutionContext } from "@/lib/workflow/resolution-checklist";
import {
  formatDateTime,
  formatDisplayDate,
  formatDisplayDateTime,
} from "@/lib/format/datetime";
import { dedupeTimelineTickets } from "@/lib/cases/timeline-dedupe";
import { formatPhoneForDisplay } from "@/lib/phone/display";
import {
  listClientExtraAddresses,
  listClientExtraPhones,
} from "@/lib/client/contact-lines";
import { toContactExtraLines } from "@/lib/client/contact-lines";
import { formatUnitSwapHistoryMessage } from "@/lib/units/unit-swap-history";
import { UnitCyclePanel } from "@/components/units/unit-cycle-panel";
import {
  canGenerateOfficialDocuments,
  canIssueFinalOfficialDocument,
  canViewOfficialDocuments,
  canEditOfficialDocumentDraftText,
} from "@/lib/official-documents/permissions";
import { listUnitGeneratedDocumentsAction, listUnitOfficialDocumentTextDraftsAction } from "@/lib/actions/official-documents";
import { UnitOfficialDocumentsPanel } from "@/components/units/unit-official-documents-panel";
import { canCreateUnitRequest } from "@/lib/requests/permissions-core";
import {
  canCancelRequest,
  canDeleteRequest,
} from "@/lib/requests/permissions.server";
import { CsSummaryHeader } from "@/components/units/cs-summary-header";
import { getMultiUnitBadgeData } from "@/lib/units/multi-unit-badge";
import {
  formatUnitDisplayDate,
  resolveUnitDisplayFields,
  serializeUnitDisplayFields,
} from "@/lib/units/unit-display-fields";
import { isDisplayRole } from "@/lib/auth/display-session";
import { SpotlightRecentRecorder } from "@/components/units/spotlight-recent-recorder";

export default async function UnitProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id, locale } = await params;
  const { tab } = await searchParams;
  const session = await auth();
  const t = await getTranslations("units");
  const tSwapOutgoing = await getTranslations("units.swap.historyOutgoing");
  const tSwapIncoming = await getTranslations("units.swap.historyIncoming");
  const tCases = await getTranslations("cases");
  const tWorkflowEdge = await getTranslations("workflow.edgeCases");
  const labels = await getDomainLabels(locale);
  const waMessageTemplate = await getWhatsAppTemplateSetting();

  const statusItems: Record<string, string> = {
    PENDING: await labels.ticketStatus("PENDING"),
    ENGINEERING: await labels.ticketStatus("ENGINEERING"),
    LEGAL: await labels.ticketStatus("LEGAL"),
    RESOLVED: await labels.ticketStatus("RESOLVED"),
  };

  const unit = await prisma.unit.findUnique({
    where: { id },
    include: {
      project: true,
      client: {
        include: {
          phones: { orderBy: { sortOrder: "asc" } },
          addresses: { orderBy: { sortOrder: "asc" } },
        },
      },
      unitClients: {
        orderBy: [{ role: "asc" }, { position: "asc" }],
        include: {
          client: {
            include: {
              phones: { orderBy: { sortOrder: "asc" } },
              addresses: { orderBy: { sortOrder: "asc" } },
            },
          },
        },
      },
      agent: true,
      contractWorkflow: true,
      finishing: true,
      tickets: {
        where: notDeleted,
        include: {
          agent: true,
          createdBy: {
            select: { id: true, name: true, email: true, role: true },
          },
          underReviewBy: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!unit) notFound();

  const rosterAgents = await getAssignableAgentUsers();

  const csScope =
    session?.user.role === "CS_AGENT"
      ? await resolveCsAgentScope(session.user)
      : null;

  const unitRequests = session?.user ? await listUnitRequestsForUnit(id) : [];

  const officialDocsEnabled = unit.project.unitCycleEnabled;
  const generatedOfficialDocuments =
    session?.user && officialDocsEnabled && canViewOfficialDocuments(session.user.role)
      ? await listUnitGeneratedDocumentsAction(id)
      : [];
  const officialDocumentTextDrafts =
    session?.user && officialDocsEnabled && canViewOfficialDocuments(session.user.role)
      ? await listUnitOfficialDocumentTextDraftsAction(id)
      : [];
  const canEditOfficialDocText =
    session?.user && officialDocsEnabled
      ? canEditOfficialDocumentDraftText(session.user.role)
      : false;
  const canViewOfficialDocDraftText =
    session?.user && officialDocsEnabled
      ? canViewOfficialDocuments(session.user.role) && !canEditOfficialDocText
      : false;
  const canGenerateOfficialDocs =
    session?.user && officialDocsEnabled
      ? canGenerateOfficialDocuments(session.user.role)
      : false;
  const canIssueFinalOfficialDocs =
    session?.user && officialDocsEnabled
      ? canIssueFinalOfficialDocument(session.user.role)
      : false;
  const canCreateUnitRequestForDocs =
    session?.user && officialDocsEnabled
      ? canCreateUnitRequest(session.user.role)
      : false;
  const approvedRequestsForDocs = unitRequests
    .filter((r) => r.status === "APPROVED")
    .map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      submittedAt: r.submittedAt,
      updatedAt: r.updatedAt,
      description: r.description,
    }));

  const officialDraftLinkedRequestIds = new Set(
    officialDocumentTextDrafts
      .map((draft) => draft.unitRequestId)
      .filter((id): id is string => Boolean(id))
  );
  const boundRequestsForDocs =
    session?.user && officialDocsEnabled
      ? unitRequests
          .filter((request) => officialDraftLinkedRequestIds.has(request.id))
          .map((request) => ({
            id: request.id,
            type: request.type,
            status: request.status,
            submittedAt: request.submittedAt,
            updatedAt: request.updatedAt,
            description: request.description,
            canCancel: canCancelRequest({
              role: session.user.role,
              userId: session.user.id,
              requestedById: request.requestedById,
              status: request.status,
            }),
            canDelete: canDeleteRequest({
              role: session.user.role,
              userId: session.user.id,
              requestedById: request.requestedById,
              status: request.status,
            }),
          }))
      : [];

  const projectLabel = await labels.project(unit.project.name);
  const agentLabel = unit.agent
    ? await labels.staffName(unit.agent.name)
    : labels.unassigned;
  const handoverLabel = await labels.handoverStatus(
    unit.contractWorkflow?.handoverStatus ?? "PENDING"
  );
  const finishingLabel = unit.finishing?.packageType
    ? await labels.finishingPackage(unit.finishing.packageType)
    : unit.finishing?.packageLabel
      ? unit.finishing.packageLabel
      : unit.finishing?.finishingType
        ? await labels.finishingType(unit.finishing.finishingType)
        : "-";
  const companyLabel = unit.finishing?.executingCompany
    ? await labels.executingCompany(unit.finishing.executingCompany)
    : unit.finishing?.companyName ?? "-";
  const canEditAdmin = session?.user.role
    ? isAdminUnitManager(session.user.role)
    : false;
  const isCommunityViewer = session?.user.role === "COMMUNITY_MANAGEMENT";
  const communityCanActOnUnit =
    !isCommunityViewer || isCommunityManagedProject(unit.project);
  const clientEditMode = session?.user.role
    ? resolveUnitClientEditMode(session.user.role)
    : "none";
  const profileEditLevel =
    clientEditMode === "admin"
      ? "admin"
      : clientEditMode === "phoneAddress"
        ? "phoneAddress"
        : clientEditMode === "communityExtras" && communityCanActOnUnit
          ? "communityExtras"
          : "none";

  const canManageCoOwners =
    session?.user.role != null
      ? canManageUnitCoOwners(session.user.role)
      : false;
  const canAddCoOwner =
    session?.user.role != null
      ? canAddUnitCoOwner(session.user.role, unit.project) &&
        (session.user.role !== "COMMUNITY_MANAGEMENT" || communityCanActOnUnit)
      : false;

  const canManageTickets = session?.user
    ? canManageUnitTickets(session.user)
    : false;

  const hasResolvedCase = unit.tickets.some((ticket) => ticket.status === "RESOLVED");
  const activeTicket =
    unit.tickets.find((ticket) => ticket.status !== "RESOLVED") ?? null;
  const resolvedTicket =
    unit.tickets.find((ticket) => ticket.status === "RESOLVED") ?? null;

  const timelineReplyRows: UnitTicketReplyRow[] = unit.tickets.map((ticket) => ({
    id: ticket.id,
    unitId: ticket.unitId,
    status: ticket.status,
    pendingParty: ticket.pendingParty,
    repliesToCallLogId: ticket.repliesToCallLogId,
    category: ticket.category,
    noteKind: ticket.noteKind,
    notes: ticket.notes,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    createdBy: ticket.createdBy,
    agent: ticket.agent,
  }));
  const callLogTickets = unit.tickets.filter((ticket) =>
    isCallLogTicketRow(ticket)
  );
  const callLogReplyByTicketId = computeCallLogReplyMapForUnit(
    callLogTickets.map((t) => ({
      id: t.id,
      createdAt: t.createdAt,
      underReview:
        t.underReviewById && t.underReviewAt && t.underReviewBy
          ? {
              underReviewById: t.underReviewById,
              underReviewAt: t.underReviewAt,
              underReviewByName:
                t.underReviewBy.name?.trim() ||
                t.underReviewBy.email?.trim() ||
                "CS Agent",
            }
          : null,
    })),
    timelineReplyRows
  );
  const showCallLogReplyOnTimeline =
    session?.user?.role != null &&
    roleShowsCallLogReplyOnUnitTimeline(session.user.role);

  const openUnitRequestOptions = await Promise.all(
    unitRequests
      .filter(
        (request) =>
          request.status === UnitRequestStatus.PENDING ||
          request.status === UnitRequestStatus.DRAFT
      )
      .map(async (request) => ({
        id: request.id,
        label: await labels.unitRequestType(request.type),
      }))
  );

  const gateContext: SerializedResolutionContext = {
    ticketPendingParty: activeTicket?.pendingParty ?? "NONE",
    finishing: unit.finishing
      ? {
          phases: unit.finishing.phases,
          phase: unit.finishing.phase,
          packageType: unit.finishing.packageType,
          doorFees: unit.finishing.doorFees,
          aluminumFees: unit.finishing.aluminumFees,
          customModifications: unit.finishing.customModifications,
          modificationsCompleted: unit.finishing.modificationsCompleted,
        }
      : null,
    contractWorkflow: unit.contractWorkflow
      ? {
          hasSignedProtocol: unit.contractWorkflow.hasSignedProtocol,
          hasSignedExtension: unit.contractWorkflow.hasSignedExtension,
          hasPaidFees: unit.contractWorkflow.hasPaidFees,
          papersReceived: unit.contractWorkflow.papersReceived,
          handoverStatus: unit.contractWorkflow.handoverStatus,
          isLegallyBlocked: unit.contractWorkflow.isLegallyBlocked,
          signedContractFile: unit.contractWorkflow.signedContractFile,
        }
      : null,
  };

  const hideAddFeedback =
    hasResolvedCase &&
    (session?.user.role === "CS_AGENT" ||
      session?.user.role === "COMMUNITY_MANAGEMENT");
  const assignment = { unitAgentId: unit.agentId };
  const canEditCsChecklist =
    session?.user.role != null && csScope != null
      ? canEditCsHandoverChecklist(session.user.role, assignment, csScope)
      : false;
  const canEditLegalHandover =
    session?.user.role != null
      ? canEditLegalHandoverOnUnit(session.user.role, unit.project)
      : false;
  const canEditFinishing =
    session?.user.role != null
      ? canEditFinishingFinancialsOnUnit(
          session.user.role,
          assignment,
          csScope,
          unit.project
        )
      : false;
  const canCreateCaseOnUnit =
    session?.user != null
      ? canCreateOrUpdateCaseOnUnit(session.user.role, assignment, csScope)
      : false;
  const canLogCall =
    session?.user != null
      ? canLogCallOnUnit(
          session.user.role,
          assignment,
          csScope,
          unit.project
        )
      : false;
  const canEditOperationsArchiveFiling =
    session?.user.role != null
      ? canEditOperationsArchiveFilingOnUnit(session.user.role)
      : false;
  const canEngineeringApproveSiteVisit =
    session?.user.role != null
      ? canApproveEngineeringSiteVisitOnUnit(session.user.role)
      : false;
  const canUseEngineeringApprovals =
    session?.user.role != null
      ? canUseUnitEngineeringApprovalsPanel(session.user.role)
      : false;
  const engineeringApprovalHistory = canUseEngineeringApprovals
    ? await listUnitEngineeringApprovalHistory(unit.id)
    : [];
  const isOperationsViewer =
    session?.user.role != null && isOperationsRole(session.user.role);
  const showLegalHandoverForm =
    canEditAdmin ||
    canEditCsChecklist ||
    canEditLegalHandover ||
    canEditOperationsArchiveFiling ||
    isOperationsViewer ||
    (session?.user.role != null && isCsAgentRole(session.user.role));
  const defaultTab: UnitProfileTab =
    tab === "timeline" || tab === "legal" || tab === "financials"
      ? tab
      : "client";
  const signedProtocolAccess = session?.user
    ? await resolveSignedProtocolAccess(session.user, unit.agentId)
    : { canUpload: false, csScope: null };
  const role = session?.user.role;
  const canCsPortfolioDocs =
    role != null ? canAccessCsPortfolioDocuments(role) : false;
  const canManagePortfolioDocFiles =
    role != null ? canManageCsPortfolioDocumentFiles(role) : false;
  const canManageSignedProtocolFiles = canManagePortfolioDocFiles;
  const canUploadNationalId =
    role != null ? canUploadClientNationalIdScan(role) : false;
  const canManageNationalIdFile =
    role != null ? canManageClientNationalIdFile(role) : false;
  const canSwapClient =
    role != null ? canSwapUnitClient(role) : false;

  const workflow = unit.contractWorkflow;
  const contractUpdateFlags = workflow?.contractUnitUpdateFlags ?? [];
  const finishingContractNeedsUpdate =
    unit.finishing?.finishingContractNeedsUnitUpdate ?? false;
  const signedProtocolUploader = workflow?.signedProtocolUploadedById
    ? await prisma.user.findUnique({
        where: { id: workflow.signedProtocolUploadedById },
        select: { name: true },
      })
    : null;

  const signedProtocolInfo = {
    unitId: unit.id,
    originalName: workflow?.signedProtocolOriginalName ?? null,
    uploadedAtLabel: workflow?.signedProtocolUploadedAt
      ? formatDateTime(workflow.signedProtocolUploadedAt, locale)
      : null,
    uploadedByLabel: signedProtocolUploader?.name ?? null,
    sizeLabel:
      workflow?.signedProtocolSizeBytes != null
        ? `${(workflow.signedProtocolSizeBytes / 1024).toFixed(1)} KB`
        : null,
    hasFile: Boolean(workflow?.signedProtocolStoredName),
  };

  const isLegallyBlocked = workflow?.isLegallyBlocked ?? false;
  const inspectionDateLabel = workflow?.inspectionDate
    ? formatDisplayDate(workflow.inspectionDate, locale)
    : null;
  const assignableAgents = canEditAdmin ? rosterAgents : [];

  const poaStatusLabel = workflow?.powerOfAttorneyReceived
    ? tWorkflowEdge("poaReceived")
    : tWorkflowEdge("poaPending");

  const ownerRows = orderedUnitOwners(unit);
  let coOwnerCounter = 0;
  const owners = ownerRows.map((row) => {
    const coOwnerIndex =
      row.role === "CO_OWNER" ? ++coOwnerCounter : 0;
    const extras = toContactExtraLines(
      listClientExtraPhones(row.client),
      listClientExtraAddresses(row.client)
    );
    return {
      clientId: row.client.id,
      role: row.role,
      coOwnerIndex,
      clientName: row.client.name,
      phone1: formatPhoneForDisplay(row.client.phone1) || null,
      email: row.client.email,
      nationalId: row.client.nationalId,
      address1: row.client.address1,
      extraPhones: extras.phones,
      extraAddresses: extras.addresses,
      nationalIdFile: row.client.nationalIdFile,
    };
  });

  const swapHistoryMessage = formatUnitSwapHistoryMessage({
    locale,
    tOutgoing: (key, values) => tSwapOutgoing(key, values),
    tIncoming: (key, values) => tSwapIncoming(key, values),
    unit: {
      swapHistoryNote: unit.swapHistoryNote,
      swapOutgoingUnitId: unit.swapOutgoingUnitId,
      swapOutgoingUnitCode: unit.swapOutgoingUnitCode,
      swapOutgoingProjectName: unit.swapOutgoingProjectName,
      swapOutgoingAt: unit.swapOutgoingAt,
      swapOutgoingByName: unit.swapOutgoingByName,
      swapOutgoingClientName: unit.swapOutgoingClientName,
      swappedFromUnitId: unit.swappedFromUnitId,
      swappedFromUnitCode: unit.swappedFromUnitCode,
      swappedFromProjectName: unit.swappedFromProjectName,
      swappedFromAt: unit.swappedFromAt,
      swappedFromByName: unit.swappedFromByName,
    },
  });
  const swapHistoryIsIncoming = Boolean(
    unit.swappedFromUnitId && unit.swappedFromAt
  );

  const primaryOwner = owners.find((o) => o.role === "PRIMARY");
  const coOwnerFromLinks = owners.find((o) => o.role === "CO_OWNER");
  const currentUnitMeta = {
    unitCode: unit.unitCode,
    projectName: unit.project.name,
  };
  const primaryMultiUnitBadge = primaryOwner
    ? await getMultiUnitBadgeData(
        primaryOwner.clientId,
        unit.id,
        currentUnitMeta
      )
    : null;
  const coOwnerMultiUnitBadge = coOwnerFromLinks
    ? await getMultiUnitBadgeData(
        coOwnerFromLinks.clientId,
        unit.id,
        currentUnitMeta
      )
    : null;
  const unitDisplayFields = serializeUnitDisplayFields(
    resolveUnitDisplayFields({
      contractWorkflow: unit.contractWorkflow,
      finishing: unit.finishing,
    })
  );

  const csSummaryProps = {
    clientName: primaryOwner?.clientName ?? "",
    coOwnerDisplayName:
      coOwnerFromLinks &&
      primaryOwner &&
      !primaryOwner.clientName.includes("/")
        ? coOwnerFromLinks.clientName
        : null,
    unitCode: unit.unitCode,
    projectName: unit.project.name,
    gracePeriod: unit.gracePeriod,
    deliveryDate: unitDisplayFields.deliveryDate,
    contractDate: unitDisplayFields.saleContractDate,
    finishingType: unitDisplayFields.finishingType,
    locale,
    primaryMultiUnitBadge,
    coOwnerMultiUnitBadge,
  };

  const recordSpotlightRecent =
    session?.user &&
    session.user.role !== "ENGINEER" &&
    !isDisplayRole(session.user.role);

  return (
    <div className="space-y-6">
      {recordSpotlightRecent ? (
        <SpotlightRecentRecorder
          unitId={unit.id}
          unitCode={unit.unitCode}
          projectName={unit.project.name}
        />
      ) : null}
      {isLegallyBlocked ? <LegalBlockBanner /> : null}
      {csScope?.isPreview && csScope.previewSourceEmail ? (
        <CsAgentPreviewBanner previewSourceEmail={csScope.previewSourceEmail} />
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t("profile")}</h1>
          <p className="text-muted-foreground">
            {projectLabel}
            {" \u00b7 "}
            {unit.unitCode}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canSwapClient ? (
            <UnitSwapDialog
              sourceUnitId={unit.id}
              sourceUnitCode={unit.unitCode}
              hasClient={Boolean(unit.clientId || owners.length > 0)}
            />
          ) : null}
          <PrintProtocolButton unitId={unit.id} locale={locale} projectName={unit.project.name} />
        </div>
      </div>

      {/* CS Summary Header - prominent client info visible at a glance */}
      <CsSummaryHeader {...csSummaryProps} />

      {swapHistoryMessage ? (
        <Alert>
          <AlertDescription>
            <strong>
              {swapHistoryIsIncoming
                ? t("swap.historyTarget")
                : t("swap.historySource")}
              :
            </strong>{" "}
            {swapHistoryMessage}
          </AlertDescription>
        </Alert>
      ) : null}
      <UnitContractUpdateFlags
        contractFlags={contractUpdateFlags}
        finishingNeedsUpdate={finishingContractNeedsUpdate}
      />

      <UnitCyclePanel
        unitId={unit.id}
        userRole={session?.user.role}
        userId={session?.user.id}
        unitAgentId={unit.agentId}
        locale={locale}
      />

      <UnitRequestsPanel unitId={unit.id} requests={unitRequests} locale={locale} />

      {officialDocsEnabled && session?.user && canViewOfficialDocuments(session.user.role) ? (
        <UnitOfficialDocumentsPanel
          unitId={unit.id}
          projectName={unit.project.name}
          canEditDraftText={canEditOfficialDocText}
          canViewDraftText={canViewOfficialDocDraftText}
          canGeneratePdf={canGenerateOfficialDocs}
          canIssueFinal={canIssueFinalOfficialDocs}
          canCreateUnitRequest={canCreateUnitRequestForDocs}
          canSplitMergedHandoverOwner={canAddCoOwner}
          generatedDocuments={generatedOfficialDocuments.map((doc) => ({
            id: doc.id,
            documentType: doc.documentType,
            displayName: doc.displayName,
            templateVersion: doc.templateVersion,
            templateLocale: doc.templateLocale,
            generatedAt: doc.generatedAt,
            signedCopyOnFileAt: doc.signedCopyOnFileAt,
            isFinal: doc.isFinal,
            issuedAt: doc.issuedAt,
            issuedBy: doc.issuedBy,
            canIssueFinalFromRow:
              !doc.isFinal && doc._count.finalizedFinals === 0 && Boolean(doc.textDraftVersionId),
            generatedBy: doc.generatedBy,
          }))}
          textDrafts={officialDocumentTextDrafts.map((draft) => ({
            id: draft.id,
            documentType: draft.documentType,
            templateLocale: draft.templateLocale,
            title: draft.title,
            updatedAt: draft.updatedAt,
            versionCount: draft._count.versions,
            updatedByName: draft.updatedBy?.name ?? draft.createdBy.name,
            unitRequestId: draft.unitRequestId,
          }))}
          boundRequests={boundRequestsForDocs}
          approvedRequests={approvedRequestsForDocs}
        />
      ) : null}

      {isCommunityViewer && !communityCanActOnUnit ? (
        <Alert>
          <AlertDescription>{t("communityJamilaActionsOnly")}</AlertDescription>
        </Alert>
      ) : null}

      <UnitProfileTabs defaultTab={defaultTab}>
        <TabsList>
          <TabsTrigger value="client">{t("clientInfo")}</TabsTrigger>
          <TabsTrigger value="financials">{t("financials")}</TabsTrigger>
          <TabsTrigger value="legal">{t("legalStatus")}</TabsTrigger>
          <TabsTrigger value="timeline">{t("timeline")}</TabsTrigger>
        </TabsList>

        <TabsContent value="client" className="space-y-4">
          <UnitOwnersTab
            unitId={unit.id}
            owners={owners}
            profileEditLevel={profileEditLevel}
            canManageCoOwners={canManageCoOwners}
            canAddCoOwner={canAddCoOwner}
            agentOptions={assignableAgents}
            contactDisabled={isLegallyBlocked}
            showCommunityJamilaHint={
              isCommunityViewer && !communityCanActOnUnit
            }
            unitDefaults={{
              unitId: unit.id,
              deliveryYear: unit.deliveryYear ?? null,
              gracePeriod: unit.gracePeriod ?? null,
              contractPricePerMeter: unit.contractPricePerMeter ?? null,
              type: unit.type,
              unitCode: unit.unitCode,
              projectName: projectLabel,
              agentLabel,
              agentId: unit.agentId ?? null,
              area: unit.area ?? null,
              canUploadNationalId,
              canManageNationalIdFile,
              waMessageTemplate,
            }}
          />
        </TabsContent>

        <TabsContent value="financials" className="space-y-6">
          {canUseEngineeringApprovals ? (
            <UnitEngineeringApprovalsPanel
              canUse={canUseEngineeringApprovals}
              history={engineeringApprovalHistory}
              defaults={{
                unitId: unit.id,
                siteVisitDone: unit.contractWorkflow?.siteVisitDone ?? false,
                siteVisitDate1:
                  unit.contractWorkflow?.siteVisitDate1?.toISOString() ?? null,
                siteVisitDate2:
                  unit.contractWorkflow?.siteVisitDate2?.toISOString() ?? null,
                siteVisitDate3:
                  unit.contractWorkflow?.siteVisitDate3?.toISOString() ?? null,
                phases:
                  unit.finishing?.phases?.length
                    ? unit.finishing.phases
                    : unit.finishing?.phase
                      ? [unit.finishing.phase]
                      : ["NOT_STARTED"],
                packageType: unit.finishing?.packageType ?? null,
                customModifications: unit.finishing?.customModifications ?? null,
                modificationsCompleted:
                  unit.finishing?.modificationsCompleted ?? true,
              }}
            />
          ) : null}
          <UnitFinishingForm
            canEditManagement={canEditAdmin}
            canEditFinishing={canEditFinishing}
            defaults={{
              unitId: unit.id,
              packageType: unit.finishing?.packageType ?? null,
              executingCompany: unit.finishing?.executingCompany ?? null,
              contractDate:
                unitDisplayFields.finishingContractDate ??
                unit.finishing?.contractDate?.toISOString() ??
                null,
              datedAt: unit.finishing?.datedAt?.toISOString() ?? null,
              deliveryDate: unitDisplayFields.deliveryDate,
              emailDate: unit.finishing?.emailDate?.toISOString() ?? null,
              pricePerMeter: unit.finishing?.pricePerMeter ?? null,
              totalFinishingPrice: unit.finishing?.totalFinishingPrice ?? null,
              doorFees: unit.finishing?.doorFees ?? null,
              aluminumFees: unit.finishing?.aluminumFees ?? null,
              phases:
                unit.finishing?.phases?.length
                  ? unit.finishing.phases
                  : unit.finishing?.phase
                    ? [unit.finishing.phase]
                    : [],
              currentFinishingStatus: unit.finishing?.currentFinishingStatus ?? null,
              customModifications: unit.finishing?.customModifications ?? null,
              modificationsCompleted: unit.finishing?.modificationsCompleted ?? true,
              packageLabel: unit.finishing?.packageLabel ?? null,
              companyName: unit.finishing?.companyName ?? null,
              finishingType: unitDisplayFields.finishingType,
              finishingContractFile: unit.finishing?.finishingContractFile ?? null,
            }}
            canUploadFinishingContract={canCsPortfolioDocs}
            canManageFinishingContractFiles={canManagePortfolioDocFiles}
            packageDisplayLabel={finishingLabel}
            companyDisplayLabel={companyLabel}
          />
        </TabsContent>

        <TabsContent value="legal" className="space-y-4">
          {showLegalHandoverForm ? (
            <UnitLegalHandoverForm
              canEditManagement={canEditAdmin || canEditLegalHandover}
              canEditCsChecklist={canEditCsChecklist}
              canEngineeringApproveSiteVisit={canEngineeringApproveSiteVisit}
              canEditOperationsArchiveFiling={canEditOperationsArchiveFiling}
              canUploadGracePeriodAnnex={canCsPortfolioDocs}
              canManageGracePeriodAnnexFiles={canManagePortfolioDocFiles}
              canUploadSignedContract={signedProtocolAccess.canUpload}
              canManageSignedContractFiles={canManageSignedProtocolFiles}
              signedProtocolInfo={signedProtocolInfo}
              defaults={{
                unitId: unit.id,
                extensionAnnexFile: workflow?.extensionAnnexFile ?? null,
                signedContractFile: workflow?.signedContractFile ?? null,
                signedProtocolStoredName: workflow?.signedProtocolStoredName ?? null,
                contractUnitUpdateFlags: contractUpdateFlags,
                handoverStatus: unit.contractWorkflow?.handoverStatus ?? "PENDING",
                actionLabel: unit.contractWorkflow?.actionLabel ?? null,
                contractDate: unitDisplayFields.saleContractDate,
                deliveryDate: unitDisplayFields.deliveryDate,
                hasPreliminarySaleContract:
                  unit.contractWorkflow?.hasPreliminarySaleContract ?? false,
                hasSignedProtocol: unit.contractWorkflow?.hasSignedProtocol ?? false,
                signedProtocolDate:
                  unit.contractWorkflow?.signedProtocolDate?.toISOString() ?? null,
                hasSignedExtension: unit.contractWorkflow?.hasSignedExtension ?? false,
                signedExtensionDate:
                  unit.contractWorkflow?.signedExtensionDate?.toISOString() ?? null,
                hasFinalSaleContract:
                  unit.contractWorkflow?.hasFinalSaleContract ?? false,
                finalSaleContractDate:
                  unit.contractWorkflow?.finalSaleContractDate?.toISOString() ?? null,
                hasPaidFees: unit.contractWorkflow?.hasPaidFees ?? false,
                papersReceived: unit.contractWorkflow?.papersReceived ?? false,
                powerOfAttorneyReceived:
                  unit.contractWorkflow?.powerOfAttorneyReceived ?? false,
                isLegallyBlocked: unit.contractWorkflow?.isLegallyBlocked ?? false,
                inspectionDate:
                  unit.contractWorkflow?.inspectionDate?.toISOString() ?? null,
                siteVisitDone: unit.contractWorkflow?.siteVisitDone ?? false,
                siteVisitDate1:
                  unit.contractWorkflow?.siteVisitDate1?.toISOString() ?? null,
                siteVisitDate2:
                  unit.contractWorkflow?.siteVisitDate2?.toISOString() ?? null,
                siteVisitDate3:
                  unit.contractWorkflow?.siteVisitDate3?.toISOString() ?? null,
                clientInspectionNotes:
                  unit.contractWorkflow?.clientInspectionNotes ?? null,
                dhlSentToClient: unit.contractWorkflow?.dhlSentToClient ?? false,
                dhlSentToClientDate:
                  unit.contractWorkflow?.dhlSentToClientDate?.toISOString() ?? null,
                dhlReceivedFromClient:
                  unit.contractWorkflow?.dhlReceivedFromClient ?? false,
                dhlReceivedFromClientDate:
                  unit.contractWorkflow?.dhlReceivedFromClientDate?.toISOString() ??
                  null,
                paperHandoverPreliminaryCopy:
                  unit.contractWorkflow?.paperHandoverPreliminaryCopy ?? false,
                paperHandoverOriginalProtocol:
                  unit.contractWorkflow?.paperHandoverOriginalProtocol ?? false,
                paperHandoverFinishingPapers:
                  unit.contractWorkflow?.paperHandoverFinishingPapers ?? false,
                paperHandoverKeyReceived:
                  unit.contractWorkflow?.paperHandoverKeyReceived ?? false,
              }}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{t("legalStatus")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <strong>{t("handoverStatus")}:</strong>{" "}
                  <Badge>{handoverLabel}</Badge>
                </p>
                <p>
                  <strong>{t("actionLabel")}:</strong>{" "}
                  {unit.contractWorkflow?.actionLabel ?? "-"}
                </p>
                <p>
                  <strong>{t("contractDate")}:</strong>{" "}
                  {formatUnitDisplayDate(unitDisplayFields.saleContractDate, locale) ??
                    "-"}
                </p>
                <p>
                  <strong>{t("deliveryDate")}:</strong>{" "}
                  {formatUnitDisplayDate(unitDisplayFields.deliveryDate, locale) ?? "-"}
                </p>
                <p>
                  <strong>{tWorkflowEdge("powerOfAttorneyReceived")}:</strong>{" "}
                  {poaStatusLabel}
                </p>
                <p>
                  <strong>{tWorkflowEdge("inspectionDate")}:</strong>{" "}
                  {inspectionDateLabel
                    ? tWorkflowEdge("inspectionScheduled", { date: inspectionDateLabel })
                    : tWorkflowEdge("inspectionNotSet")}
                </p>
              </CardContent>
            </Card>
          )}
          {!showLegalHandoverForm ? (
            <>
              <UnitDocumentUpload
                unitId={unit.id}
                documentType="extensionAnnex"
                existingFile={workflow?.extensionAnnexFile ?? null}
                canUploadWhenEmpty={canCsPortfolioDocs}
                canManageFiles={canManagePortfolioDocFiles}
                canView={
                  canCsPortfolioDocs ||
                  canManagePortfolioDocFiles ||
                  Boolean(workflow?.extensionAnnexFile)
                }
              />
              <SignedProtocolUpload
                info={signedProtocolInfo}
                canUpload={signedProtocolAccess.canUpload}
                canManageFiles={canManageSignedProtocolFiles}
                hasResolvedCase={hasResolvedCase}
              />
              <UnitDocumentUpload
                unitId={unit.id}
                documentType="signedContract"
                existingFile={workflow?.signedContractFile ?? null}
                canUploadWhenEmpty={signedProtocolAccess.canUpload}
                canManageFiles={canManageSignedProtocolFiles}
                canView={
                  signedProtocolAccess.canUpload ||
                  canManageSignedProtocolFiles ||
                  Boolean(workflow?.signedContractFile)
                }
                required
              />
            </>
          ) : null}
        </TabsContent>

        <TabsContent value="timeline" className="space-y-4">
          {hasResolvedCase ? (
            <SignedProtocolUpload
              info={signedProtocolInfo}
              canUpload={signedProtocolAccess.canUpload}
              canManageFiles={canManageSignedProtocolFiles}
              hasResolvedCase={hasResolvedCase}
            />
          ) : null}
          <UnitTimelineCrud
            unitId={unit.id}
            tickets={(
              await Promise.all(
                dedupeTimelineTickets(unit.tickets).map(async (ticket) => ({
                  id: ticket.id,
                  notes: ticket.notes,
                  repliesToCallLogId: ticket.repliesToCallLogId,
                  category: ticket.category,
                  categoryLabel: await labels.ticketCategory(ticket.category),
                  noteKind: ticket.noteKind,
                  noteKindLabel: ticket.noteKind
                    ? ticket.noteKind === "OUTBOUND_CALL" &&
                      ticket.outboundCallOutcome
                      ? `${await labels.ticketNoteKind(ticket.noteKind)} · ${await labels.outboundCallOutcome(ticket.outboundCallOutcome)}`
                      : await labels.ticketNoteKind(ticket.noteKind)
                    : null,
                  callLogReply:
                    showCallLogReplyOnTimeline &&
                    isCallLogTicketRow(ticket)
                      ? (callLogReplyByTicketId.get(ticket.id) ?? null)
                      : null,
                  status: ticket.status,
                  pendingParty: ticket.pendingParty ?? "NONE",
                  pendingPartyLabel: await labels.pendingParty(
                    ticket.pendingParty ?? "NONE"
                  ),
                  nextFollowUpDate: ticket.nextFollowUpDate?.toISOString() ?? "",
                  statusLabel: await labels.ticketStatus(ticket.status),
                  agentLabel: ticket.agent
                    ? await labels.staffName(ticket.agent.name)
                    : labels.unassigned,
                  createdAt: ticket.createdAt.toISOString(),
                  createdAtLabel: formatDisplayDateTime(
                    ticket.createdAt,
                    locale
                  ),
                  displayNotes: isAwaitingResponseNote(ticket.notes)
                    ? tCases("awaitingResponse")
                    : formatCallLogNotesForDisplay(ticket.notes),
                  canEdit:
                    !isCommunityViewer &&
                    !isOperationsViewer &&
                    (session?.user.role !== "CS_AGENT" ||
                      canCreateCaseOnUnit),
                }))
              )
            )}
            statusItems={statusItems}
            timelineLabel={t("timeline")}
            noTicketsLabel={t("noTickets")}
            addFeedbackLabel={t("addFeedback")}
            notesPlaceholder={t("notesPlaceholder")}
            canManageTickets={canManageTickets}
            canUseManagementOverride={
              session?.user
                ? canUseManagementOverride(session.user)
                : false
            }
            hasResolvedCase={hasResolvedCase}
            activeTicketId={activeTicket?.id ?? null}
            resolvedTicketId={resolvedTicket?.id ?? null}
            gateContext={gateContext}
            hideAddFeedback={
              hideAddFeedback ||
              isCommunityViewer ||
              isOperationsViewer ||
              !canCreateCaseOnUnit
            }
            canBypassGates={session?.user?.role === "SUPER_ADMIN"}
            canLogCall={canLogCall && !isOperationsViewer}
            canReplyToCallLogs={
              session?.user?.role != null &&
              isCsAgentRole(session.user.role) &&
              canCreateCaseOnUnit &&
              !isOperationsViewer
            }
            viewerUserId={session?.user?.id}
            viewerRole={session?.user?.role}
            openUnitRequestOptions={openUnitRequestOptions}
          />
        </TabsContent>
      </UnitProfileTabs>
    </div>
  );
}
