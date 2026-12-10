"use client";

import { useMemo, useState, useTransition, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { toast } from "sonner";
import type {
  OfficialDocumentType,
  UnitRequestStatus,
  UnitRequestType,
} from "@prisma/client";

import {
  generateOfficialDocumentAction,
  issueFinalOfficialDocumentAction,
  applyOfficialHandoverVariantAction,
  getOfficialDocumentTextDraftAction,
  prepareOfficialDocumentTextDraftAction,
  saveOfficialDocumentTextDraftAction,
} from "@/lib/actions/official-documents";
import { convertMergedHandoverOwnerToCoOwner } from "@/lib/actions/unit-clients";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_OFFICIAL_DOCUMENT_TYPE,
  ENABLED_OFFICIAL_DOCUMENT_TYPES,
} from "@/lib/official-documents/enabled-document-types";
import {
  buildPrefilledCreateUnitRequestHref,
  canEditOfficialDocumentDraftNow,
  filterApprovedRequestsForDocumentType,
  formatApprovedUnitRequestOptionLabel,
  resolveAutoLinkedUnitRequestId,
} from "@/lib/official-documents/approved-request-option";
import { requiredRequestTypeForDocument } from "@/lib/official-documents/request-binding";
import { formatDisplayDateTime } from "@/lib/format/datetime";
import { cn } from "@/lib/utils";
import { handoverUsesOfficialMasters } from "@/lib/official-documents/handover/constants";
import {
  listOfficialHandoverTemplateKeysForProject,
  officialHandoverVariantLabelKey,
} from "@/lib/official-documents/handover/variant-options";
import { formatHandoverGenerateBlockedMessage } from "@/lib/official-documents/handover/generate-guard";
import {
  listMissingFieldsInBody,
  officialHandoverMissingFieldLabel,
} from "@/lib/official-documents/handover/missing-fields-ui";
import type { HandoverTemplateKey } from "@/lib/print/handover-templates/types";
import { GeneratedDocumentActions } from "@/components/units/generated-document-actions";
import { UnitRequestCancelDeleteControls } from "@/components/requests/unit-request-cancel-delete-controls";

type GeneratedRow = {
  id: string;
  documentType: OfficialDocumentType;
  displayName: string;
  templateVersion: number;
  templateLocale: string;
  generatedAt: Date;
  signedCopyOnFileAt: Date | null;
  isFinal: boolean;
  issuedAt: Date | null;
  issuedBy: { name: string } | null;
  canIssueFinalFromRow: boolean;
  generatedBy: { name: string };
};

type TextDraftRow = {
  id: string;
  documentType: OfficialDocumentType;
  templateLocale: string;
  title: string;
  updatedAt: Date;
  versionCount: number;
  updatedByName: string;
  unitRequestId?: string | null;
};

export type OfficialDocumentBoundRequest = {
  id: string;
  type: UnitRequestType;
  status: UnitRequestStatus;
  submittedAt: Date | null;
  updatedAt: Date;
  description: string | null;
  canCancel: boolean;
  canDelete: boolean;
};

export type UnitRequestOption = {
  id: string;
  type: UnitRequestType;
  status: string;
  submittedAt: Date | null;
  updatedAt: Date;
  description: string | null;
};

export function UnitOfficialDocumentsPanel({
  unitId,
  projectName,
  canEditDraftText,
  canViewDraftText,
  canGeneratePdf,
  canCreateUnitRequest,
  canSplitMergedHandoverOwner,
  canIssueFinal,
  generatedDocuments,
  textDrafts,
  boundRequests,
  approvedRequests,
}: {
  unitId: string;
  projectName: string;
  canEditDraftText: boolean;
  canViewDraftText: boolean;
  canGeneratePdf: boolean;
  canIssueFinal: boolean;
  canCreateUnitRequest: boolean;
  canSplitMergedHandoverOwner: boolean;
  generatedDocuments: GeneratedRow[];
  textDrafts: TextDraftRow[];
  boundRequests: OfficialDocumentBoundRequest[];
  approvedRequests: UnitRequestOption[];
}) {
  const t = useTranslations("officialDocuments");
  const tEnums = useTranslations("enums");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [issueFinalDocId, setIssueFinalDocId] = useState<string | null>(null);
  const [isIssuingFinal, setIsIssuingFinal] = useState(false);
  const [documentType, setDocumentType] = useState<OfficialDocumentType>(
    DEFAULT_OFFICIAL_DOCUMENT_TYPE
  );
  const [unitRequestId, setUnitRequestId] = useState<string>("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [editorLocale, setEditorLocale] = useState<string>(locale);
  const [editorTitle, setEditorTitle] = useState("");
  const [editorBody, setEditorBody] = useState("");
  const [handoverTemplateKey, setHandoverTemplateKey] = useState<
    HandoverTemplateKey | null
  >(null);
  const [versionHistory, setVersionHistory] = useState<
    Array<{ id: string; createdAt: string; editorName: string }>
  >([]);
  const [proposedOfficialBody, setProposedOfficialBody] = useState<string | null>(
    null
  );
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorLiveBodyRef = useRef("");
  const [editorTextKey, setEditorTextKey] = useState(0);
  const [handoverMergedOwnerConvert, setHandoverMergedOwnerConvert] = useState<{
    primaryClientId: string;
    owner1Name: string;
    owner2Name: string;
  } | null>(null);
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const [convertNationalId, setConvertNationalId] = useState("");
  const [convertPhone, setConvertPhone] = useState("");
  const [convertEmail, setConvertEmail] = useState("");
  const [convertAddress, setConvertAddress] = useState("");
  const [convertSubmitting, setConvertSubmitting] = useState(false);

  const remountEditorTextarea = () => setEditorTextKey((k) => k + 1);

  const readEditorBodyFromDom = () => {
    const domValue = editorTextareaRef.current?.value;
    if (domValue != null && domValue !== "") {
      return domValue.trimEnd();
    }
    return (editorLiveBodyRef.current || editorBody).trimEnd();
  };

  const documentTypeItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const type of ENABLED_OFFICIAL_DOCUMENT_TYPES) {
      items[type] = tEnums(`officialDocumentType.${type}`);
    }
    return items;
  }, [tEnums]);

  const handoverVariantKeys = useMemo(
    () => listOfficialHandoverTemplateKeysForProject(projectName),
    [projectName]
  );

  const showHandoverVariantPicker =
    documentType === "HANDOVER_RECORD" &&
    handoverUsesOfficialMasters(projectName) &&
    handoverVariantKeys.length > 0;

  const missingFieldKeys = useMemo(
    () => listMissingFieldsInBody(editorBody),
    [editorBody]
  );

  const handoverVariantItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const key of handoverVariantKeys) {
      items[key] = t(officialHandoverVariantLabelKey(key));
    }
    return items;
  }, [handoverVariantKeys, t]);

  const handoverVariantLabel =
    (handoverTemplateKey && handoverVariantItems[handoverTemplateKey]) ||
    t("handoverVariantAuto");

  const documentTypeLabel =
    documentTypeItems[documentType] ?? tEnums(`officialDocumentType.${documentType}`);

  const needsRequest = Boolean(requiredRequestTypeForDocument(documentType));
  const requiredRequestType = requiredRequestTypeForDocument(documentType);

  const requestOptions = useMemo(
    () => filterApprovedRequestsForDocumentType(approvedRequests, requiredRequestType),
    [approvedRequests, requiredRequestType]
  );

  const resolvedUnitRequestId = useMemo(() => {
    const autoId = resolveAutoLinkedUnitRequestId({
      needsRequest,
      requestOptions,
      unitRequestId,
    });
    return autoId !== undefined ? autoId : unitRequestId;
  }, [needsRequest, requestOptions, unitRequestId]);

  const canEditNow = canEditOfficialDocumentDraftNow({
    needsRequest,
    unitRequestId: resolvedUnitRequestId,
  });

  const formatRequestLabel = (request: UnitRequestOption) =>
    formatApprovedUnitRequestOptionLabel({
      typeLabel: tEnums(`unitRequestType.${request.type}`),
      submittedAt: request.submittedAt,
      updatedAt: request.updatedAt,
      description: request.description,
      locale,
    });

  const linkedRequestItems = useMemo(() => {
    const items: Record<string, string> = {};
    if (!needsRequest) {
      items.__none__ = t("linkedRequestNone");
    }
    for (const req of requestOptions) {
      items[req.id] = formatRequestLabel(req);
    }
    return items;
  }, [needsRequest, requestOptions, t, locale, tEnums]);

  const linkedRequestValue = needsRequest
    ? resolvedUnitRequestId || null
    : resolvedUnitRequestId || "__none__";
  const selectedRequest = requestOptions.find((r) => r.id === resolvedUnitRequestId);
  const linkedRequestLabel = selectedRequest
    ? formatRequestLabel(selectedRequest)
    : needsRequest
      ? t("linkedRequestSelectApproved")
      : t("linkedRequestNone");

  const requiredRequestTypeLabel = requiredRequestType
    ? tEnums(`unitRequestType.${requiredRequestType}`)
    : "";

  const openEditor = (input: {
    draftId?: string;
    create?: boolean;
  }) => {
    startTransition(async () => {
      const result = await prepareOfficialDocumentTextDraftAction({
        unitId,
        documentType,
        locale,
        unitRequestId: resolvedUnitRequestId || null,
        draftId: input.draftId ?? null,
      });
      if (!result.success) {
        toast.error(result.error ?? t("draftPrepareFailed"));
        return;
      }
      if (!result.draftId) {
        toast.error(t("draftPrepareFailed"));
        return;
      }

      const detail = await getOfficialDocumentTextDraftAction(result.draftId);
      setActiveDraftId(result.draftId);
      setEditorTitle(result.title ?? detail?.title ?? "");
      setEditorBody(result.body ?? detail?.currentBody ?? "");
      editorLiveBodyRef.current = result.body ?? detail?.currentBody ?? "";
      remountEditorTextarea();
      setProposedOfficialBody(result.proposedOfficialBody ?? null);
      setEditorLocale(result.locale ?? detail?.templateLocale ?? locale);
      setHandoverTemplateKey(
        (result.handoverTemplateKey ??
          detail?.handoverTemplateKey ??
          null) as HandoverTemplateKey | null
      );
      setHandoverMergedOwnerConvert(result.handoverMergedOwnerConvert ?? null);
      setVersionHistory(
        detail?.versions.map((v) => ({
          id: v.id,
          createdAt: v.createdAt.toISOString(),
          editorName: v.editedBy.name,
        })) ?? []
      );
      setEditorOpen(true);
    });
  };

  const openViewDraft = (draftId: string) => {
    startTransition(async () => {
      const detail = await getOfficialDocumentTextDraftAction(draftId);
      if (!detail) {
        toast.error(t("draftLoadFailed"));
        return;
      }
      setActiveDraftId(draftId);
      setEditorTitle(detail.title);
      setEditorBody(detail.currentBody);
      editorLiveBodyRef.current = detail.currentBody;
      remountEditorTextarea();
      setProposedOfficialBody(null);
      setEditorLocale(detail.templateLocale);
      setHandoverTemplateKey(
        (detail.handoverTemplateKey ?? null) as HandoverTemplateKey | null
      );
      setVersionHistory(
        detail.versions.map((v) => ({
          id: v.id,
          createdAt: v.createdAt.toISOString(),
          editorName: v.editedBy.name,
        }))
      );
      setEditorOpen(true);
    });
  };

  const applyHandoverVariant = (key: HandoverTemplateKey) => {
    if (!activeDraftId) return;
    startTransition(async () => {
      const result = await applyOfficialHandoverVariantAction({
        draftId: activeDraftId,
        handoverTemplateKey: key,
      });
      if (!result.success) {
        toast.error(result.error ?? t("handoverVariantApplyFailed"));
        return;
      }
      setHandoverTemplateKey(key);
      if (result.body) {
        setEditorBody(result.body);
        remountEditorTextarea();
      }
      if (result.title) setEditorTitle(result.title);
      if (result.handoverMissingFieldKeys?.length) {
        toast.warning(t("handoverMissingFieldsWarning"));
      }
      router.refresh();
    });
  };

  const saveDraft = () => {
    if (!activeDraftId) return;
    const bodyToPersist = readEditorBodyFromDom();
    setIsSavingDraft(true);
    startTransition(() => {
      void (async () => {
        try {
          const result = await saveOfficialDocumentTextDraftAction({
            draftId: activeDraftId,
            body: bodyToPersist,
          });
          if (!result.success) {
            toast.error(result.error ?? t("draftSaveFailed"));
            return;
          }
          setEditorBody(bodyToPersist);
          editorLiveBodyRef.current = bodyToPersist;
          toast.success(t("draftSaved"));
          const detail = await getOfficialDocumentTextDraftAction(activeDraftId);
          setVersionHistory(
            detail?.versions.map((v) => ({
              id: v.id,
              createdAt: v.createdAt.toISOString(),
              editorName: v.editedBy.name,
            })) ?? []
          );
          router.refresh();
        } finally {
          setIsSavingDraft(false);
        }
      })();
    });
  };

  const submitMergedOwnerSplit = () => {
    if (!handoverMergedOwnerConvert) return;
    setConvertSubmitting(true);
    startTransition(() => {
      void (async () => {
        try {
          const result = await convertMergedHandoverOwnerToCoOwner({
            unitId,
            confirmSplit: true,
            coOwnerNationalId: convertNationalId.trim(),
            coOwnerPhone: convertPhone.trim() || null,
            coOwnerEmail: convertEmail.trim() || null,
            coOwnerAddress: convertAddress.trim() || null,
          });
          if (!result.success) {
            toast.error(result.error ?? t("handoverSplitMergedOwnerFailed"));
            return;
          }
          toast.success(t("handoverSplitMergedOwnerSuccess"));
          setConvertDialogOpen(false);
          setHandoverMergedOwnerConvert(null);
          if (activeDraftId) {
            const refresh = await prepareOfficialDocumentTextDraftAction({
              unitId,
              documentType: "HANDOVER_RECORD",
              locale: editorLocale,
              unitRequestId: resolvedUnitRequestId || null,
              draftId: activeDraftId,
            });
            if (refresh.success && refresh.body) {
              setEditorBody(refresh.body);
              editorLiveBodyRef.current = refresh.body;
              remountEditorTextarea();
            }
            if (refresh.handoverTemplateKey) {
              setHandoverTemplateKey(
                refresh.handoverTemplateKey as HandoverTemplateKey
              );
            }
            setHandoverMergedOwnerConvert(
              refresh.handoverMergedOwnerConvert ?? null
            );
          }
          router.refresh();
        } finally {
          setConvertSubmitting(false);
        }
      })();
    });
  };

  const generatePdf = () => {
    if (!activeDraftId) {
      toast.error(t("draftPrepareFailed"));
      return;
    }
    const bodyToPersist = readEditorBodyFromDom();
    const blocked = formatHandoverGenerateBlockedMessage(bodyToPersist, editorLocale);
    if (blocked) {
      toast.error(blocked);
      return;
    }
    setIsGeneratingDraft(true);
    startTransition(() => {
      void (async () => {
        try {
          const saveResult = await saveOfficialDocumentTextDraftAction({
            draftId: activeDraftId,
            body: bodyToPersist,
          });
          if (!saveResult.success) {
            toast.error(saveResult.error ?? t("draftSaveFailed"));
            return;
          }
          setEditorBody(bodyToPersist);
          editorLiveBodyRef.current = bodyToPersist;

          const result = await generateOfficialDocumentAction({
            unitId,
            textDraftId: activeDraftId,
          });
          if (!result.success) {
            toast.error(result.error ?? t("generateFailed"));
            return;
          }
          toast.success(t("generateSuccess"));
          setEditorOpen(false);
          router.refresh();
        } catch (error) {
          console.error("Generate draft PDF failed", error);
          toast.error(t("generateFailed"));
        } finally {
          setIsGeneratingDraft(false);
        }
      })();
    });
  };

  const reopenVersion = (versionId: string) => {
    if (!activeDraftId) return;
    startTransition(() => {
      void (async () => {
        const detail = await getOfficialDocumentTextDraftAction(activeDraftId);
        const version = detail?.versions.find((v) => v.id === versionId);
        if (!version) return;
        setEditorBody(version.body);
        editorLiveBodyRef.current = version.body;
        remountEditorTextarea();
      })();
    });
  };

  const editorRtl = editorLocale === "ar";

  const showRequestBindingUi = canEditDraftText || canCreateUnitRequest;

  const boundRequestIds = useMemo(
    () => new Set(boundRequests.map((request) => request.id)),
    [boundRequests]
  );

  const unboundTextDrafts = useMemo(
    () =>
      textDrafts.filter(
        (draft) =>
          !draft.unitRequestId || !boundRequestIds.has(draft.unitRequestId)
      ),
    [textDrafts, boundRequestIds]
  );

  const renderTextDraftRow = (draft: TextDraftRow) => (
  <>
    <div>
      <p className="font-medium">{draft.title}</p>
      <p className="text-xs text-muted-foreground">
        {tEnums(`officialDocumentType.${draft.documentType}`)}
        {" · "}
        {draft.templateLocale} · {t("draftVersionCount", { count: draft.versionCount })}
        {" · "}
        {draft.updatedByName}
      </p>
    </div>
    {canEditDraftText ? (
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => openEditor({ draftId: draft.id })}
      >
        {t("reopenDraft")}
      </Button>
    ) : canViewDraftText ? (
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => openViewDraft(draft.id)}
      >
        {t("viewDraft")}
      </Button>
    ) : null}
  </>
);

  const formatBoundRequestSummary = (request: OfficialDocumentBoundRequest) =>
    formatApprovedUnitRequestOptionLabel({
      typeLabel: tEnums(`unitRequestType.${request.type}`),
      submittedAt: request.submittedAt,
      updatedAt: request.updatedAt,
      description: request.description,
      locale,
    });

  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card p-4">
      <div>
        <h3 className="font-heading text-lg font-semibold">{t("panelTitle")}</h3>
        <p className="text-sm text-muted-foreground">{t("panelHint")}</p>
      </div>

      {showRequestBindingUi ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("documentType")}</Label>
            <Select
              value={documentType}
              items={documentTypeItems}
              onValueChange={(v) => {
                setDocumentType(v as OfficialDocumentType);
                setUnitRequestId("");
              }}
            >
              <SelectTrigger>
                <SelectValue>{documentTypeLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ENABLED_OFFICIAL_DOCUMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {tEnums(`officialDocumentType.${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t("linkedRequest")}</Label>
            <Select
              value={linkedRequestValue}
              items={linkedRequestItems}
              onValueChange={(v) =>
                setUnitRequestId(v && v !== "__none__" ? v : "")
              }
            >
              <SelectTrigger
                disabled={needsRequest && requestOptions.length === 0}
                className="w-full"
              >
                <SelectValue
                  placeholder={
                    needsRequest ? t("linkedRequestSelectApproved") : t("linkedRequestOptional")
                  }
                >
                  {linkedRequestLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {!needsRequest ? (
                  <SelectItem value="__none__">{t("linkedRequestNone")}</SelectItem>
                ) : null}
                {requestOptions.map((req) => (
                  <SelectItem key={req.id} value={req.id}>
                    {formatRequestLabel(req)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {needsRequest && requestOptions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/60 bg-muted/20 p-3 text-sm">
                <p className="text-muted-foreground">
                  {t("noApprovedRequestNotice", { type: requiredRequestTypeLabel })}
                </p>
                {canCreateUnitRequest && requiredRequestType ? (
                  <Button
                    type="button"
                    className="mt-2"
                    size="sm"
                    variant="outline"
                    render={
                      <Link
                        href={buildPrefilledCreateUnitRequestHref({
                          unitId,
                          requestType: requiredRequestType,
                        })}
                      />
                    }
                  >
                    {t("createRequestType", { type: requiredRequestTypeLabel })}
                  </Button>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("askCsToCreateRequest", { type: requiredRequestTypeLabel })}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("linkedRequestHint")}</p>
            )}
          </div>
          {canEditDraftText ? (
            <div className="sm:col-span-2">
              <Button
                type="button"
                disabled={pending || !canEditNow}
                onClick={() => openEditor({ create: true })}
              >
                {t("editText")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("viewOnlyHint")}</p>
      )}

      {boundRequests.length > 0 ? (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">{t("textDraftsTitle")}</h4>
          {boundRequests.map((request) => {
            const requestDrafts = textDrafts.filter(
              (draft) => draft.unitRequestId === request.id
            );
            return (
              <div
                key={request.id}
                className="overflow-hidden rounded-lg border border-border/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/40 bg-muted/20 p-3 [dir=rtl]:flex-row-reverse">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 [dir=rtl]:flex-row-reverse">
                      <p className="text-sm font-medium">
                        {tEnums(`unitRequestType.${request.type}`)}
                      </p>
                      <Badge variant="outline">
                        {tEnums(`unitRequestStatus.${request.status}`)}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatBoundRequestSummary(request)}
                    </p>
                  </div>
                  <UnitRequestCancelDeleteControls
                    requestId={request.id}
                    canCancel={request.canCancel}
                    canDelete={request.canDelete}
                    disabled={pending}
                    onSuccess={() => router.refresh()}
                  />
                </div>
                {requestDrafts.length > 0 ? (
                  <ul className="divide-y divide-border/50">
                    {requestDrafts.map((draft) => (
                      <li
                        key={draft.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm [dir=rtl]:flex-row-reverse"
                      >
                        {renderTextDraftRow(draft)}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {unboundTextDrafts.length > 0 ? (
        <div className="space-y-2">
          {boundRequests.length === 0 ? (
            <h4 className="text-sm font-medium">{t("textDraftsTitle")}</h4>
          ) : null}
          <ul className="divide-y divide-border/50 rounded-lg border border-border/40">
            {unboundTextDrafts.map((draft) => (
              <li
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm [dir=rtl]:flex-row-reverse"
              >
                {renderTextDraftRow(draft)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ul className="divide-y divide-border/50 rounded-lg border border-border/40">
        {generatedDocuments.length === 0 ? (
          <li className="p-4 text-sm text-muted-foreground">{t("empty")}</li>
        ) : (
          generatedDocuments.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm [dir=rtl]:flex-row-reverse"
            >
              <div>
                <p className="font-medium">{doc.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  {tEnums(`officialDocumentType.${doc.documentType}`)}
                  {" · "}
                  v{doc.templateVersion} ({doc.templateLocale}) · {doc.generatedBy.name}
                </p>
                {doc.isFinal && doc.issuedBy && doc.issuedAt ? (
                  <p className="text-xs text-muted-foreground">
                    {t("issuedByLine", {
                      name: doc.issuedBy.name,
                      date: formatDisplayDateTime(doc.issuedAt, locale),
                    })}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 [dir=rtl]:flex-row-reverse">
                {doc.isFinal ? (
                  <Badge variant="secondary">{t("finalBadge")}</Badge>
                ) : doc.signedCopyOnFileAt ? (
                  <Badge variant="secondary">{t("signedOnFile")}</Badge>
                ) : (
                  <Badge variant="outline">{t("draftWatermark")}</Badge>
                )}
                {canIssueFinal && doc.canIssueFinalFromRow ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-official-generated-document-issue-final-id={doc.id}
                    onClick={() => setIssueFinalDocId(doc.id)}
                  >
                    {t("issueFinalVersion")}
                  </Button>
                ) : null}
                <GeneratedDocumentActions unitId={unitId} documentId={doc.id} />
              </div>
            </li>
          ))
        )}
      </ul>

      <Dialog
        open={issueFinalDocId !== null}
        onOpenChange={(open) => {
          if (!open && !isIssuingFinal) setIssueFinalDocId(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("issueFinalVersion")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("issueFinalConfirm")}</p>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={isIssuingFinal}
              onClick={() => setIssueFinalDocId(null)}
            >
              {t("issueFinalCancel")}
            </Button>
            <Button
              type="button"
              data-testid="confirm-issue-final-version"
              disabled={isIssuingFinal || !issueFinalDocId}
              onClick={() => {
                if (!issueFinalDocId) return;
                setIsIssuingFinal(true);
                startTransition(async () => {
                  const result = await issueFinalOfficialDocumentAction({
                    unitId,
                    generatedDocumentId: issueFinalDocId,
                  });
                  setIsIssuingFinal(false);
                  if (result.success) {
                    toast.success(t("issueFinalSuccess"));
                    setIssueFinalDocId(null);
                    router.refresh();
                  } else {
                    toast.error(result.error ?? t("issueFinalFailed"));
                  }
                });
              }}
            >
              {isIssuingFinal ? t("issueFinalSubmitting") : t("issueFinalConfirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("editTextDialogTitle")}</DialogTitle>
            <p className="text-sm text-muted-foreground">{editorTitle}</p>
          </DialogHeader>
          {proposedOfficialBody ? (
            <div className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-sm">
              <p>{t("proposedOfficialBodyNotice")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                disabled={pending}
                onClick={() => {
                  setEditorBody(proposedOfficialBody);
                  setProposedOfficialBody(null);
                  remountEditorTextarea();
                }}
              >
                {t("loadProposedOfficialBody")}
              </Button>
            </div>
          ) : null}
          {showHandoverVariantPicker && canEditDraftText ? (
            <div className="space-y-1.5">
              <Label>{t("handoverVariantLabel")}</Label>
              <Select
                value={handoverTemplateKey ?? handoverVariantKeys[0]!}
                items={handoverVariantItems}
                onValueChange={(v) =>
                  applyHandoverVariant(v as HandoverTemplateKey)
                }
              >
                <SelectTrigger>
                  <SelectValue>{handoverVariantLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {handoverVariantKeys.map((key) => (
                    <SelectItem key={key} value={key}>
                      {handoverVariantItems[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t("handoverVariantHint")}
              </p>
            </div>
          ) : null}
          {missingFieldKeys.length > 0 ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
              <p className="font-medium">{t("handoverMissingFieldsWarning")}</p>
              {handoverMergedOwnerConvert ? (
                <p className="mt-1 text-xs">{t("handoverMergedOwnerMissingHint")}</p>
              ) : null}
              <ul className="mt-1 list-inside list-disc text-xs">
                {missingFieldKeys.map((key) => (
                  <li key={key}>
                    {officialHandoverMissingFieldLabel(key, editorLocale)}
                  </li>
                ))}
              </ul>
              {handoverMergedOwnerConvert && canSplitMergedHandoverOwner ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  data-testid="handover-split-merged-owner"
                  onClick={() => setConvertDialogOpen(true)}
                >
                  {t("handoverSplitMergedOwnerAction")}
                </Button>
              ) : null}
            </div>
          ) : null}
          <Textarea
            key={`${activeDraftId ?? "new"}-${editorTextKey}`}
            ref={editorTextareaRef}
            value={editorBody}
            onChange={(e) => {
              editorLiveBodyRef.current = e.target.value;
              setEditorBody(e.target.value);
            }}
            readOnly={!canEditDraftText}
            rows={18}
            dir={editorRtl ? "rtl" : "ltr"}
            className={cn(
              "min-h-[320px] font-mono text-sm leading-relaxed",
              editorRtl && "font-[family-name:var(--font-arabic)] text-right",
              missingFieldKeys.length > 0 && "ring-1 ring-amber-500/50"
            )}
          />
          {versionHistory.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                {t("versionHistory")}
              </p>
              <ul className="max-h-32 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                {versionHistory.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {v.editorName} · {formatDisplayDateTime(v.createdAt, locale)}
                    </span>
                    {canEditDraftText ? (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        onClick={() => reopenVersion(v.id)}
                      >
                        {t("loadVersion")}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <DialogFooter className="flex-col items-stretch gap-2 sm:justify-start">
            {missingFieldKeys.length > 0 ? (
              <p className="text-xs text-amber-900 dark:text-amber-100" role="status">
                {formatHandoverGenerateBlockedMessage(editorBody, editorLocale) ??
                  t("handoverMissingFieldsWarning")}
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {canEditDraftText ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isSavingDraft || isGeneratingDraft}
                onClick={saveDraft}
              >
                {isSavingDraft ? t("draftSaving") : t("saveDraftText")}
              </Button>
            ) : null}
            {canGeneratePdf ? (
              <Button
                type="button"
                data-testid="generate-draft-pdf"
                disabled={isGeneratingDraft}
                onClick={generatePdf}
              >
                {isGeneratingDraft ? t("generating") : t("generateDraft")}
              </Button>
            ) : null}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={convertDialogOpen} onOpenChange={setConvertDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("handoverSplitMergedOwnerTitle")}</DialogTitle>
          </DialogHeader>
          {handoverMergedOwnerConvert ? (
            <SplitMergedOwnerConfirmForm
              hints={handoverMergedOwnerConvert}
              locale={editorLocale}
              nationalId={convertNationalId}
              phone={convertPhone}
              email={convertEmail}
              address={convertAddress}
              onNationalId={setConvertNationalId}
              onPhone={setConvertPhone}
              onEmail={setConvertEmail}
              onAddress={setConvertAddress}
            />
          ) : null}
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={convertSubmitting}
              onClick={() => setConvertDialogOpen(false)}
            >
              {t("handoverSplitMergedOwnerCancel")}
            </Button>
            <Button
              type="button"
              data-testid="handover-split-merged-owner-confirm"
              disabled={convertSubmitting || !convertNationalId.trim()}
              onClick={submitMergedOwnerSplit}
            >
              {convertSubmitting
                ? t("handoverSplitMergedOwnerSubmitting")
                : t("handoverSplitMergedOwnerConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SplitMergedOwnerConfirmForm({
  hints,
  locale,
  nationalId,
  phone,
  email,
  address,
  onNationalId,
  onPhone,
  onEmail,
  onAddress,
}: {
  hints: { owner1Name: string; owner2Name: string };
  locale: string;
  nationalId: string;
  phone: string;
  email: string;
  address: string;
  onNationalId: (v: string) => void;
  onPhone: (v: string) => void;
  onEmail: (v: string) => void;
  onAddress: (v: string) => void;
}) {
  const t = useTranslations("officialDocuments");
  return (
    <div className="space-y-3 text-sm">
      <p>{t("handoverSplitMergedOwnerDescription")}</p>
      <ul className="rounded-md border border-border/60 bg-muted/30 p-3 text-xs">
        <li>
          <span className="font-medium">{t("handoverSplitPrimaryLabel")}: </span>
          {hints.owner1Name}
        </li>
        <li className="mt-1">
          <span className="font-medium">{t("handoverSplitCoOwnerLabel")}: </span>
          {hints.owner2Name}
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("handoverSplitMergedOwnerAuditNotice")}
      </p>
      <div className="space-y-2">
        <Label htmlFor="co-owner-nid">{t("handoverSplitCoOwnerNationalId")}</Label>
        <Input
          id="co-owner-nid"
          value={nationalId}
          onChange={(e) => onNationalId(e.target.value)}
          dir={locale === "ar" ? "rtl" : "ltr"}
        />
        <Label htmlFor="co-owner-phone">{t("handoverSplitCoOwnerPhone")}</Label>
        <Input
          id="co-owner-phone"
          value={phone}
          onChange={(e) => onPhone(e.target.value)}
        />
        <Label htmlFor="co-owner-address">{t("handoverSplitCoOwnerAddress")}</Label>
        <Input
          id="co-owner-address"
          value={address}
          onChange={(e) => onAddress(e.target.value)}
          dir={locale === "ar" ? "rtl" : "ltr"}
        />
        <Label htmlFor="co-owner-email">{t("handoverSplitCoOwnerEmail")}</Label>
        <Input
          id="co-owner-email"
          type="email"
          value={email}
          onChange={(e) => onEmail(e.target.value)}
        />
      </div>
    </div>
  );
}
