"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

import { deleteUnit, updateUnit } from "@/lib/actions/units";
import {
  UNIT_TYPE_OPTIONS,
  csAgentUnitProfileFormSchema,
  unitProfileFormSchema,
  type UnitProfileFormInput,
} from "@/lib/validations/unit-profile";
import { useCrudToast } from "@/hooks/use-crud-toast";
import { useDomainLabels } from "@/hooks/use-domain-labels";
import { PhoneCountryBadge } from "@/components/phone/phone-country-badge";
import {
  mergePhoneInputClassName,
  phoneLtrInputDir,
} from "@/components/phone/phone-ltr";
import { ClientPhoneRow } from "@/components/units/client-phone-row";
import {
  ClientContactExtras,
  type ContactExtraLine,
} from "@/components/units/client-contact-extras";
import { NationalIdUpload } from "@/components/units/national-id-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { currencySuffix } from "@/lib/format/currency";
import { cn } from "@/lib/utils";
import { readOnlyDisplayInputProps } from "@/lib/ui/read-only-display-input";
import { Alert, AlertDescription } from "@/components/ui/alert";

function firstFormErrorMessage(errors: FieldErrors<UnitProfileFormInput>): string | undefined {
  for (const value of Object.values(errors)) {
    if (value && typeof value === "object" && "message" in value && value.message) {
      return String(value.message);
    }
  }
  return undefined;
}

export type UnitClientFormDefaults = {
  unitId: string;
  clientName: string;
  phone1: string | null;
  email: string | null;
  nationalId: string | null;
  address1: string | null;
  extraPhones: ContactExtraLine[];
  extraAddresses: ContactExtraLine[];
  deliveryYear: string | null;
  gracePeriod: string | null;
  contractPricePerMeter: number | null;
  type: string;
  unitCode: string;
  projectName: string;
  agentLabel: string;
  agentId: string | null;
  area: number | null;
  clientId: string | null;
  nationalIdFile: string | null;
  canUploadNationalId: boolean;
  canManageNationalIdFile: boolean;
  waMessageTemplate: string;
};

export type UnitProfileEditLevel =
  | "none"
  | "communityExtras"
  | "communityJamila"
  | "phoneAddress"
  | "admin";

export function UnitClientForm({
  defaults,
  profileEditLevel,
  hideClientContact = false,
  contactDisabled = false,
  agentOptions = [],
  showCommunityJamilaHint = false,
  isPrimaryOwner = true,
}: {
  defaults: UnitClientFormDefaults;
  profileEditLevel: UnitProfileEditLevel;
  hideClientContact?: boolean;
  contactDisabled?: boolean;
  agentOptions?: Array<{ id: string; name: string }>;
  showCommunityJamilaHint?: boolean;
  isPrimaryOwner?: boolean;
}) {
  const canEditPhonesAndAddresses =
    profileEditLevel === "phoneAddress" || profileEditLevel === "admin";
  const canEditIdentity =
    profileEditLevel === "admin" ||
    profileEditLevel === "communityJamila" ||
    profileEditLevel === "phoneAddress";
  const canEditCommunityExtras = profileEditLevel === "communityExtras";
  const canEditCommunityJamila = profileEditLevel === "communityJamila";
  const canEditAdmin = profileEditLevel === "admin";
  const allowRemovePersistedExtras = canEditAdmin;
  const canSubmitProfile =
    canEditPhonesAndAddresses || canEditCommunityJamila;
  const locale = useLocale();
  const isRtl = locale === "ar";
  const t = useTranslations("units");
  const tOwners = useTranslations("units.owners");
  const tClient = useTranslations("client");
  const tUnit = useTranslations("unit");
  const tFields = useTranslations("fields");
  const tCommon = useTranslations("common");
  const labels = useDomainLabels();
  const router = useRouter();
  const { pending, runAction } = useCrudToast();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const extrasFingerprint = useMemo(
    () =>
      JSON.stringify({
        unitId: defaults.unitId,
        phones: defaults.extraPhones,
        addresses: defaults.extraAddresses,
      }),
    [defaults.extraAddresses, defaults.extraPhones, defaults.unitId]
  );

  const [contactExtras, setContactExtras] = useState({
    phones: defaults.extraPhones,
    addresses: defaults.extraAddresses,
  });
  const [appliedExtrasFingerprint, setAppliedExtrasFingerprint] =
    useState(extrasFingerprint);

  if (extrasFingerprint !== appliedExtrasFingerprint) {
    setAppliedExtrasFingerprint(extrasFingerprint);
    setContactExtras({
      phones: defaults.extraPhones,
      addresses: defaults.extraAddresses,
    });
  }

  const formDefaults = useMemo(
    (): UnitProfileFormInput => ({
      unitId: defaults.unitId,
      clientId: defaults.clientId ?? undefined,
      clientName: defaults.clientName === "—" ? "" : defaults.clientName,
      phone1: defaults.phone1 ?? "",
      phone2: "",
      email: defaults.email ?? "",
      nationalId: defaults.nationalId ?? "",
      address1: defaults.address1 ?? "",
      address2: "",
      deliveryYear: defaults.deliveryYear ?? "",
      gracePeriod: defaults.gracePeriod ?? "",
      contractPricePerMeter: defaults.contractPricePerMeter ?? "",
      area: defaults.area ?? "",
      type: defaults.type as UnitProfileFormInput["type"],
      unitCode: defaults.unitCode,
      agentId: defaults.agentId ?? "",
    }),
    [defaults]
  );

  const formResolver = useMemo(
    () =>
      zodResolver(
        profileEditLevel === "phoneAddress"
          ? csAgentUnitProfileFormSchema
          : unitProfileFormSchema
      ),
    [profileEditLevel]
  );

  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
  } = useForm<UnitProfileFormInput>({
    resolver: formResolver,
    defaultValues: formDefaults,
  });

  const typeItems = useMemo(() => {
    const items: Record<string, string> = {};
    for (const value of UNIT_TYPE_OPTIONS) {
      items[value] = labels.unitType(value);
    }
    return items;
  }, [labels]);

  const agentSelectItems = useMemo(() => {
    const items: Record<string, string> = {
      "": labels.unassigned,
    };
    for (const agent of agentOptions) {
      items[agent.id] = labels.staffName(agent.name);
    }
    return items;
  }, [agentOptions, labels]);

  useEffect(() => {
    const current = defaults.agentId ?? "";
    if (current && !agentSelectItems[current]) {
      setValue("agentId", "");
    }
  }, [agentSelectItems, defaults.agentId, setValue]);

  const currencyLabel = currencySuffix(locale);
  const phone1Value = watch("phone1");

  function onSubmit(values: UnitProfileFormInput) {
    setValidationMessage(null);
    runAction(
      () =>
        updateUnit({
          ...values,
          extraPhones: contactExtras.phones,
          extraAddresses: contactExtras.addresses,
        }),
      "saved"
    );
  }

  function onInvalid(errors: FieldErrors<UnitProfileFormInput>) {
    setValidationMessage(
      firstFormErrorMessage(errors) ?? t("formValidationFailed")
    );
  }

  const contactExtrasMode =
    canEditCommunityExtras || canEditCommunityJamila
      ? "communityAddOnly"
      : canEditPhonesAndAddresses
        ? "editable"
        : "readonly";

  function onConfirmDelete() {
    runAction(async () => {
      const result = await deleteUnit(defaults.unitId);
      if (result.success) {
        setDeleteOpen(false);
        router.push("/units");
        router.refresh();
      }
      return result;
    }, "deleted");
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit, onInvalid)}
      className="space-y-6"
      dir={isRtl ? "rtl" : "ltr"}
      noValidate
    >
      <input type="hidden" {...register("unitId")} />
      <input type="hidden" {...register("clientId")} />

      {validationMessage ? (
        <Alert variant="destructive">
          <AlertDescription>{validationMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("clientInfo")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {hideClientContact ? (
            <div className="space-y-2 text-sm">
              <p>
                <strong>{t("client")}:</strong> {t("contactRestricted")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("contactRestrictedHint")}
              </p>
            </div>
          ) : canEditCommunityJamila ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="clientName">{t("client")}</Label>
                <Input
                  id="clientName"
                  disabled={pending}
                  required
                  {...register("clientName")}
                />
                {isPrimaryOwner ? (
                  <p className="text-xs text-muted-foreground">
                    {tOwners("nameSplitHint")}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">{tCommon("email")}</Label>
                <Input
                  id="email"
                  type="email"
                  disabled={pending}
                  {...register("email")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="nationalId">{tFields("nationalId")}</Label>
                <Input id="nationalId" disabled={pending} {...register("nationalId")} />
              </div>
              <NationalIdUpload
                unitId={defaults.unitId}
                clientId={defaults.clientId}
                hasFile={Boolean(defaults.nationalIdFile)}
                canUpload={defaults.canUploadNationalId}
                canManageFiles={defaults.canManageNationalIdFile}
                onExtractedId={(nationalId) =>
                  setValue("nationalId", nationalId, { shouldDirty: true })
                }
              />
              <ClientPhoneRow
                label={t("phone1")}
                phone={defaults.phone1}
                clientName={defaults.clientName}
                unitCode={defaults.unitCode}
                projectName={defaults.projectName}
                messageTemplate={defaults.waMessageTemplate}
                contactDisabled={contactDisabled}
              />
              <p className="text-sm">
                <strong>{tClient("address1")}:</strong> {defaults.address1 ?? "—"}
              </p>
            </div>
          ) : canEditCommunityExtras ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 text-sm">
                <p>
                  <strong>{t("client")}:</strong> {defaults.clientName}
                </p>
                <ClientPhoneRow
                  label={t("phone1")}
                  phone={defaults.phone1}
                  clientName={defaults.clientName}
                  unitCode={defaults.unitCode}
                  projectName={defaults.projectName}
                  messageTemplate={defaults.waMessageTemplate}
                  contactDisabled={contactDisabled}
                />
                <p>
                  <strong>{tClient("address1")}:</strong> {defaults.address1 ?? "—"}
                </p>
                <p>
                  <strong>{tCommon("email")}:</strong> {defaults.email ?? "—"}
                </p>
                <p>
                  <strong>{tFields("nationalId")}:</strong>{" "}
                  {defaults.nationalId ?? "—"}
                </p>
              </div>
            </div>
          ) : canEditPhonesAndAddresses ? (
            <div className="grid gap-4 md:grid-cols-2">
              {isPrimaryOwner ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="unitCode">{t("unitCode")}</Label>
                    <Input
                      id="unitCode"
                      {...register("unitCode")}
                      {...readOnlyDisplayInputProps(canEditAdmin, pending)}
                    />
                  </div>
                  {canEditAdmin ? (
                    <div className="space-y-2">
                      <Label htmlFor="agentId">{t("agent")}</Label>
                      <Controller
                        control={control}
                        name="agentId"
                        render={({ field }) => {
                          const raw = field.value ?? "";
                          const resolved =
                            raw && agentSelectItems[raw] ? raw : "";
                          return (
                            <Select
                              value={resolved}
                              onValueChange={field.onChange}
                              items={agentSelectItems}
                              disabled={pending}
                            >
                              <SelectTrigger id="agentId" className="w-full">
                                <SelectValue placeholder={labels.unassigned} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="">{labels.unassigned}</SelectItem>
                                {agentOptions.map((agent) => (
                                  <SelectItem key={agent.id} value={agent.id}>
                                    {labels.staffName(agent.name)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          );
                        }}
                      />
                    </div>
                  ) : (
                    <p className="text-sm sm:pt-7">
                      <strong>{t("agent")}:</strong> {defaults.agentLabel}
                    </p>
                  )}
                </>
              ) : null}
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="clientName">{t("client")}</Label>
                <Input
                  id="clientName"
                  required={canEditIdentity}
                  {...register("clientName")}
                  {...readOnlyDisplayInputProps(canEditIdentity, pending)}
                />
                {isPrimaryOwner && canEditIdentity ? (
                  <p className="text-xs text-muted-foreground">
                    {tOwners("nameSplitHint")}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone1">{t("phone1")}</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="phone1"
                    dir={phoneLtrInputDir}
                    className={mergePhoneInputClassName("min-w-[12rem] flex-1")}
                    disabled={pending}
                    {...register("phone1")}
                  />
                  <PhoneCountryBadge phone={phone1Value} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">{tCommon("email")}</Label>
                <Input
                  id="email"
                  type="email"
                  {...register("email")}
                  {...readOnlyDisplayInputProps(canEditIdentity, pending)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="nationalId">{tFields("nationalId")}</Label>
                <Input
                  id="nationalId"
                  {...register("nationalId")}
                  {...readOnlyDisplayInputProps(canEditIdentity, pending)}
                />
              </div>
              <NationalIdUpload
                unitId={defaults.unitId}
                clientId={defaults.clientId}
                hasFile={Boolean(defaults.nationalIdFile)}
                canUpload={canEditIdentity && defaults.canUploadNationalId}
                canManageFiles={defaults.canManageNationalIdFile}
                onExtractedId={
                  canEditIdentity
                    ? (nationalId) =>
                        setValue("nationalId", nationalId, { shouldDirty: true })
                    : undefined
                }
              />
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                <strong>{t("client")}:</strong> {defaults.clientName}
              </p>
              <ClientPhoneRow
                label={t("phone1")}
                phone={defaults.phone1}
                clientName={defaults.clientName}
                unitCode={defaults.unitCode}
                projectName={defaults.projectName}
                messageTemplate={defaults.waMessageTemplate}
                contactDisabled={contactDisabled}
              />
              <p>
                <strong>{tCommon("email")}:</strong> {defaults.email ?? "—"}
              </p>
              <p>
                <strong>{tFields("nationalId")}:</strong>{" "}
                {defaults.nationalId ?? "—"}
              </p>
              <NationalIdUpload
                unitId={defaults.unitId}
                clientId={defaults.clientId}
                hasFile={Boolean(defaults.nationalIdFile)}
                canUpload={defaults.canUploadNationalId}
                canManageFiles={defaults.canManageNationalIdFile}
              />
            </div>
          )}

          {isPrimaryOwner ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="area">{t("area")}</Label>
              {canEditAdmin ? (
                <div className="relative">
                  <Input
                    id="area"
                    type="number"
                    step="any"
                    min="0"
                    disabled={pending}
                    className={cn(isRtl ? "pl-12" : "pr-12")}
                    {...register("area")}
                  />
                  <span
                    className={cn(
                      "pointer-events-none absolute inset-y-0 flex items-center text-xs font-medium text-muted-foreground",
                      isRtl ? "left-3" : "right-3"
                    )}
                  >
                    m²
                  </span>
                </div>
              ) : (
                <p className="text-sm">
                  {defaults.area != null ? `${defaults.area} m²` : "—"}
                </p>
              )}
            </div>
            {!canEditPhonesAndAddresses ? (
              <p className="text-sm sm:pt-7">
                <strong>{t("agent")}:</strong> {defaults.agentLabel}
              </p>
            ) : null}
          </div>
          ) : null}
        </CardContent>
      </Card>

      {!hideClientContact && canEditPhonesAndAddresses ? (
        <Card>
          <CardHeader>
            <CardTitle>{tClient("address1")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label htmlFor="address1">{tClient("address1")}</Label>
              <Input
                id="address1"
                disabled={pending}
                {...register("address1")}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!hideClientContact ? (
        <Card>
          <CardHeader>
            <CardTitle>{tClient("contacts.additionalTitle")}</CardTitle>
            {canEditCommunityExtras || canEditCommunityJamila ? (
              <p className="text-sm text-muted-foreground">{t("communityExtrasHint")}</p>
            ) : showCommunityJamilaHint ? (
              <p className="text-sm text-muted-foreground">
                {t("communityJamilaActionsOnly")}
              </p>
            ) : null}
          </CardHeader>
          <CardContent>
            {!canEditPhonesAndAddresses &&
            !canEditCommunityExtras &&
            !canEditCommunityJamila ? (
              <p className="mb-4 text-sm">
                <strong>{tClient("address1")}:</strong> {defaults.address1 ?? "—"}
              </p>
            ) : null}
            <ClientContactExtras
              unitId={defaults.unitId}
              clientId={defaults.clientId}
              clientName={defaults.clientName}
              unitCode={defaults.unitCode}
              projectName={defaults.projectName}
              messageTemplate={defaults.waMessageTemplate}
              extraPhones={contactExtras.phones}
              extraAddresses={contactExtras.addresses}
              mode={contactExtrasMode}
              contactDisabled={contactDisabled}
              allowRemovePersistedExtras={allowRemovePersistedExtras}
              onExtrasChange={
                canEditPhonesAndAddresses
                  ? (next) => setContactExtras(next)
                  : undefined
              }
            />
          </CardContent>
        </Card>
      ) : null}

      {isPrimaryOwner ? (
      <Card>
        <CardHeader>
          <CardTitle>{t("type")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label>{t("type")}</Label>
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  items={typeItems}
                  disabled={!canEditAdmin || pending}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIT_TYPE_OPTIONS.map((value) => (
                      <SelectItem key={value} value={value}>
                        {labels.unitType(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deliveryYear">{tUnit("deliveryYear")}</Label>
            <Input
              id="deliveryYear"
              disabled={!canEditAdmin || pending}
              placeholder="2028"
              {...register("deliveryYear")}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="gracePeriod">{tUnit("gracePeriod")}</Label>
            <Input
              id="gracePeriod"
              disabled={!canEditAdmin || pending}
              {...register("gracePeriod")}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contractPricePerMeter">
              {tUnit("contractPricePerMeter")}
            </Label>
            <div className="relative">
              <Input
                id="contractPricePerMeter"
                type="number"
                step="any"
                min="0"
                disabled={!canEditAdmin || pending}
                className={cn(isRtl ? "pl-14" : "pr-14")}
                {...register("contractPricePerMeter")}
              />
              <span
                className={cn(
                  "pointer-events-none absolute inset-y-0 flex items-center text-xs font-medium text-muted-foreground",
                  isRtl ? "left-3" : "right-3"
                )}
              >
                {currencyLabel}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {canSubmitProfile ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {canEditAdmin && isPrimaryOwner ? (
            <>
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => setDeleteOpen(true)}
              >
                {t("deleteUnit")}
              </Button>
              <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t("deleteUnitTitle")}</DialogTitle>
                    <DialogDescription>
                      {t("deleteUnitConfirm", {
                        unitCode: defaults.unitCode,
                        project: defaults.projectName,
                      })}
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDeleteOpen(false)}
                    >
                      {tCommon("cancel")}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={pending}
                      onClick={onConfirmDelete}
                    >
                      {t("deleteUnitAction")}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={pending} className="sm:ms-auto">
            {tCommon("save")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
