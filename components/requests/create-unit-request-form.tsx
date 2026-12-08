"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { toast } from "sonner";
import { ArchiveFileRequestPriority, UnitRequestType } from "@prisma/client";

import {
  createUnitRequestAction,
  resolveUnitForRequestPickerAction,
  searchUnitsForRequestPickerAction,
} from "@/lib/actions/unit-requests";
import { createBulkArchiveCheckAction } from "@/lib/actions/archive-check";
import { ArchiveRequestDocumentChecklist } from "@/components/requests/archive-request-document-checklist";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UnitSearchCombobox } from "@/components/units/unit-search-combobox";
import type { UnitRequestPickerOption } from "@/lib/units/unit-request-search";
import {
  requestTypesGroupedByRoutingDepartment,
  routingDepartmentForRequestType,
} from "@/lib/requests/request-routing-departments";
import type { ArchiveFileKind } from "@prisma/client";

export function CreateUnitRequestForm({
  defaultUnitId,
  defaultRequestType,
  projects = [],
}: {
  defaultUnitId?: string;
  defaultRequestType?: UnitRequestType;
  projects?: Array<{ id: string; name: string }>;
}) {
  const t = useTranslations("requests.create");
  const tEnums = useTranslations("enums");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selectedUnit, setSelectedUnit] = useState<UnitRequestPickerOption | null>(
    null
  );
  const [selectedSwapTarget, setSelectedSwapTarget] =
    useState<UnitRequestPickerOption | null>(null);
  const [type, setType] = useState<UnitRequestType>(
    defaultRequestType ?? UnitRequestType.CONTRACT_ISSUE_OR_AMENDMENT
  );
  const [description, setDescription] = useState("");
  const [archiveScope, setArchiveScope] = useState<"single" | "bulk">("single");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [archiveDocumentKinds, setArchiveDocumentKinds] = useState<ArchiveFileKind[]>(
    []
  );
  const [archiveFilePriority, setArchiveFilePriority] =
    useState<ArchiveFileRequestPriority>("NORMAL");

  const typeGroups = useMemo(() => requestTypesGroupedByRoutingDepartment(), []);

  const requestTypeItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const group of typeGroups) {
      for (const value of group.types) {
        const dept = tEnums(
          `unitRequestRoutingDepartment.${group.department}`
        );
        items[value] = `${tEnums(`unitRequestType.${value}`)} · ${dept}`;
      }
    }
    return items;
  }, [tEnums, typeGroups]);

  const requestTypeLabel = requestTypeItems[type] ?? type;
  const targetDepartmentLabel = tEnums(
    `unitRequestRoutingDepartment.${routingDepartmentForRequestType(type)}`
  );

  const archiveScopeItems = useMemo(
    () => ({
      single: t("archiveScopeSingle"),
      bulk: t("archiveScopeBulk"),
    }),
    [t]
  );

  const projectItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const project of projects) {
      items[project.id] = project.name;
    }
    return items;
  }, [projects]);

  const projectLabel = projectItems[projectId] ?? "";

  const searchUnits = useCallback(
    (query: string) => searchUnitsForRequestPickerAction(query),
    []
  );

  const searchSwapTargets = useCallback(
    (query: string) =>
      selectedUnit
        ? searchUnitsForRequestPickerAction(query, selectedUnit.unitId)
        : Promise.resolve([]),
    [selectedUnit]
  );

  const handleUnitChange = useCallback((unit: UnitRequestPickerOption | null) => {
    setSelectedUnit(unit);
    setSelectedSwapTarget(null);
  }, []);

  const needsArchiveDocuments =
    type === UnitRequestType.ARCHIVE_FILE_REQUEST ||
    (type === UnitRequestType.ARCHIVE_CHECK && archiveScope === "single");

  const canSubmit =
    type === UnitRequestType.ARCHIVE_CHECK && archiveScope === "bulk"
      ? projectId.length > 0
      : type === UnitRequestType.ARCHIVE_FILE_REQUEST
        ? selectedUnit != null &&
          archiveDocumentKinds.length > 0 &&
          archiveFilePriority != null
        : type === UnitRequestType.ARCHIVE_CHECK
          ? selectedUnit != null && archiveDocumentKinds.length > 0
          : selectedUnit != null &&
            (type !== UnitRequestType.UNIT_SWAP || selectedSwapTarget != null);

  const submit = () => {
    if (type === UnitRequestType.ARCHIVE_CHECK && archiveScope === "bulk") {
      if (!projectId) {
        toast.error(t("projectRequired"));
        return;
      }
      startTransition(async () => {
        const result = await createBulkArchiveCheckAction({
          projectId,
          description,
        });
        if (!result.success) {
          toast.error(result.error ?? t("failed"));
          return;
        }
        if (result.skippedUnitCount > 0) {
          toast.success(
            t("createdBulkWithSkipped", {
              included: result.includedUnitCount,
              skipped: result.skippedUnitCount,
            })
          );
        } else {
          toast.success(t("created"));
        }
        router.push(`/requests/${result.id}`);
      });
      return;
    }

    if (!selectedUnit) {
      toast.error(t("unitRequired"));
      return;
    }
    if (type === UnitRequestType.UNIT_SWAP && !selectedSwapTarget) {
      toast.error(t("swapTargetRequired"));
      return;
    }
    if (needsArchiveDocuments && archiveDocumentKinds.length === 0) {
      toast.error(t("archiveFileKindsRequired"));
      return;
    }
    startTransition(async () => {
      const result = await createUnitRequestAction({
        unitId: selectedUnit.unitId,
        type,
        description,
        linkedSwapTargetUnitId:
          type === UnitRequestType.UNIT_SWAP
            ? selectedSwapTarget?.unitId
            : undefined,
        archiveFileKinds:
          type === UnitRequestType.ARCHIVE_FILE_REQUEST
            ? archiveDocumentKinds
            : undefined,
        archiveDocumentKinds:
          type === UnitRequestType.ARCHIVE_CHECK ? archiveDocumentKinds : undefined,
        archiveFilePriority:
          type === UnitRequestType.ARCHIVE_FILE_REQUEST
            ? archiveFilePriority
            : undefined,
      });
      if (!result.success) {
        toast.error(result.error ?? t("failed"));
        return;
      }
      toast.success(t("created"));
      router.push(`/requests/${result.id}`);
    });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {type === UnitRequestType.ARCHIVE_CHECK ? (
          <div className="md:col-span-2 space-y-1">
            <label className="text-sm font-medium">{t("archiveScope")}</label>
            <Select
              value={archiveScope}
              items={archiveScopeItems}
              onValueChange={(value) =>
                setArchiveScope(value === "bulk" ? "bulk" : "single")
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>{archiveScopeItems[archiveScope]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="single">{t("archiveScopeSingle")}</SelectItem>
                <SelectItem value="bulk">{t("archiveScopeBulk")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {type === UnitRequestType.ARCHIVE_CHECK && archiveScope === "bulk" ? (
          <div className="md:col-span-2 space-y-1">
            <label className="text-sm font-medium">{t("project")}</label>
            <Select
              value={projectId}
              items={projectItems}
              onValueChange={(value) => setProjectId(value ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("projectPlaceholder")}>
                  {projectLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <UnitSearchCombobox
            label={t("unit")}
            placeholder={t("unitSearchPlaceholder")}
            emptyHint={t("unitSearchMinChars")}
            value={selectedUnit}
            onChange={handleUnitChange}
            onSearch={searchUnits}
            onResolveUnit={resolveUnitForRequestPickerAction}
            initialUnitId={defaultUnitId}
            disabled={pending}
          />
        )}
        <div className="space-y-1">
          <label className="text-sm font-medium">{t("type")}</label>
          <Select
            value={type}
            items={requestTypeItems}
            onValueChange={(v) => setType(v as UnitRequestType)}
          >
            <SelectTrigger className="w-full">
              <SelectValue>{requestTypeLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-80">
              {typeGroups.map((group) => (
                <SelectGroup key={group.department}>
                  <SelectLabel>
                    {tEnums(`unitRequestRoutingDepartment.${group.department}`)}
                  </SelectLabel>
                  {group.types.map((value) => (
                    <SelectItem key={value} value={value}>
                      {tEnums(`unitRequestType.${value}`)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("routingDepartmentHint", { department: targetDepartmentLabel })}
          </p>
          {type === UnitRequestType.ARCHIVE_CHECK ? (
            <p className="text-xs text-muted-foreground">{t("typeHintArchiveCheck")}</p>
          ) : null}
          {type === UnitRequestType.ARCHIVE_FILE_REQUEST ? (
            <p className="text-xs text-muted-foreground">
              {t("typeHintArchiveFileRequest")}
            </p>
          ) : null}
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="text-sm font-medium">{t("description")}</label>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </div>
        {type === UnitRequestType.UNIT_SWAP ? (
          <div className="md:col-span-2">
            <UnitSearchCombobox
              label={t("swapTargetUnit")}
              placeholder={t("unitSearchPlaceholder")}
              emptyHint={
                selectedUnit ? t("unitSearchMinChars") : t("swapTargetSelectSourceFirst")
              }
              value={selectedSwapTarget}
              onChange={setSelectedSwapTarget}
              onSearch={searchSwapTargets}
              disabled={pending || !selectedUnit}
            />
          </div>
        ) : null}
        {needsArchiveDocuments ? (
          <div className="md:col-span-2 space-y-2">
            <p className="text-sm font-medium">{t("archiveFileKinds")}</p>
            <ArchiveRequestDocumentChecklist
              value={archiveDocumentKinds}
              onChange={setArchiveDocumentKinds}
              disabled={pending}
            />
          </div>
        ) : null}
        {type === UnitRequestType.ARCHIVE_FILE_REQUEST ? (
          <div className="space-y-1">
            <label className="text-sm font-medium">{t("archiveFilePriority")}</label>
            <Select
              value={archiveFilePriority}
              items={{
                NORMAL: tEnums("archiveFileRequestPriority.NORMAL"),
                URGENT: tEnums("archiveFileRequestPriority.URGENT"),
              }}
              onValueChange={(v) =>
                setArchiveFilePriority(v as ArchiveFileRequestPriority)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {tEnums(`archiveFileRequestPriority.${archiveFilePriority}`)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NORMAL">
                  {tEnums("archiveFileRequestPriority.NORMAL")}
                </SelectItem>
                <SelectItem value="URGENT">
                  {tEnums("archiveFileRequestPriority.URGENT")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="md:col-span-2">
          <Button disabled={pending || !canSubmit} onClick={submit}>
            {t("submit")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}