"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

import {
  addUnitCoOwner,
  searchClientsForCoOwnerLink,
  updateUnitOwnerNationalId,
} from "@/lib/actions/unit-clients";
import { mergeOcrNationalId } from "@/lib/client/national-id-ocr-merge";
import { shouldPersistNationalIdOnDialogClose } from "@/lib/units/co-owner-dialog-national-id";
import { PhoneCountryBadge } from "@/components/phone/phone-country-badge";
import {
  mergePhoneInputClassName,
  PhoneLtrText,
  phoneLtrInputDir,
} from "@/components/phone/phone-ltr";
import {
  ClientContactExtras,
  type ContactExtraLine,
} from "@/components/units/client-contact-extras";
import { NationalIdUpload } from "@/components/units/national-id-upload";
import { useCrudToast } from "@/hooks/use-crud-toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type LinkResult = {
  id: string;
  name: string;
  nationalId: string | null;
  phone1: string | null;
};

export function UnitCoOwnerDialog({
  unitId,
  unitCode,
  projectName,
  waMessageTemplate,
  open,
  onOpenChange,
  allowLinkExisting = true,
  canUploadNationalId = false,
  canManageNationalIdFile = false,
}: {
  unitId: string;
  unitCode: string;
  projectName: string;
  waMessageTemplate: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allowLinkExisting?: boolean;
  canUploadNationalId?: boolean;
  canManageNationalIdFile?: boolean;
}) {
  const t = useTranslations("units.owners");
  const tUnits = useTranslations("units");
  const tClient = useTranslations("client");
  const tFields = useTranslations("fields");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { pending, runAction } = useCrudToast();

  const [mode, setMode] = useState<"new" | "link">("new");
  const [name, setName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [phone1, setPhone1] = useState("");
  const [email, setEmail] = useState("");
  const [address1, setAddress1] = useState("");
  const [contactExtras, setContactExtras] = useState<{
    phones: ContactExtraLine[];
    addresses: ContactExtraLine[];
  }>({ phones: [], addresses: [] });
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LinkResult[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [createdClientId, setCreatedClientId] = useState<string | null>(null);
  const [hasNationalIdFile, setHasNationalIdFile] = useState(false);
  const [nationalIdOnRecord, setNationalIdOnRecord] = useState("");

  function resetForm() {
    setMode("new");
    setName("");
    setNationalId("");
    setPhone1("");
    setEmail("");
    setAddress1("");
    setContactExtras({ phones: [], addresses: [] });
    setSearchQuery("");
    setSearchResults([]);
    setSelectedClientId(null);
    setCreatedClientId(null);
    setHasNationalIdFile(false);
    setNationalIdOnRecord("");
  }

  function handleExtractedNationalId(extracted: string) {
    setNationalId((current) => mergeOcrNationalId(current, extracted));
  }

  async function persistNationalIdIfDirty(clientId: string) {
    const trimmed = nationalId.trim();
    const recorded = nationalIdOnRecord.trim();
    if (trimmed === recorded) {
      return { success: true as const };
    }
    const result = await updateUnitOwnerNationalId(unitId, clientId, nationalId);
    if (result.success) {
      setNationalIdOnRecord(trimmed);
      router.refresh();
    }
    return result;
  }

  function handleDoneAfterUpload() {
    if (!createdClientId) {
      handleOpenChange(false);
      return;
    }
    runAction(async () => {
      const result = await persistNationalIdIfDirty(createdClientId);
      if (result.success) handleOpenChange(false);
      return result;
    }, "saved");
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (
        createdClientId &&
        shouldPersistNationalIdOnDialogClose(
          createdClientId,
          nationalId,
          nationalIdOnRecord
        )
      ) {
        const clientId = createdClientId;
        runAction(async () => {
          const result = await persistNationalIdIfDirty(clientId);
          if (result.success) {
            resetForm();
            onOpenChange(false);
          }
          return result;
        }, "saved");
        return;
      }
      resetForm();
    }
    onOpenChange(next);
  }

  async function handleSearchInput(value: string) {
    setSearchQuery(value);
    if (mode !== "link" || value.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const result = await searchClientsForCoOwnerLink(unitId, value);
    if (result.success) setSearchResults(result.clients);
  }

  function handleSubmit() {
    runAction(async () => {
      const result = await addUnitCoOwner({
        unitId,
        mode,
        name: mode === "new" ? name : undefined,
        nationalId: mode === "new" ? nationalId : undefined,
        phone: mode === "new" ? phone1 : undefined,
        email: mode === "new" ? email : undefined,
        address: mode === "new" ? address1 : undefined,
        extraPhones:
          mode === "new" ? contactExtras.phones : undefined,
        extraAddresses:
          mode === "new" ? contactExtras.addresses : undefined,
        existingClientId: mode === "link" ? selectedClientId ?? undefined : undefined,
      });
      if (result.success) {
        router.refresh();
        if (
          mode === "link" ||
          !canUploadNationalId ||
          !result.clientId
        ) {
          handleOpenChange(false);
        } else {
          setCreatedClientId(result.clientId);
          setNationalIdOnRecord(nationalId.trim());
          setHasNationalIdFile(false);
        }
      }
      return result;
    }, "saved");
  }

  const canSubmit =
    mode === "new"
      ? name.trim().length > 0
      : selectedClientId != null;

  const showIdUploadStep = createdClientId != null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {showIdUploadStep ? tUnits("clientInfo") : t("addCoOwner")}
          </DialogTitle>
        </DialogHeader>
        {showIdUploadStep ? (
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">{t("idUploadAfterAdd")}</p>
            <div className="space-y-2">
              <Label htmlFor="co-owner-nid-post-add">{tFields("nationalId")}</Label>
              <Input
                id="co-owner-nid-post-add"
                value={nationalId}
                disabled={pending}
                onChange={(e) => setNationalId(e.target.value)}
              />
            </div>
            <NationalIdUpload
              unitId={unitId}
              clientId={createdClientId}
              hasFile={hasNationalIdFile}
              canUpload={canUploadNationalId}
              canManageFiles={canManageNationalIdFile}
              onExtractedId={handleExtractedNationalId}
              onUploadSuccess={() => setHasNationalIdFile(true)}
              onRemoveSuccess={() => setHasNationalIdFile(false)}
            />
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  if (!createdClientId) return;
                  runAction(() => persistNationalIdIfDirty(createdClientId), "saved");
                }}
              >
                {tCommon("save")}
              </Button>
              <Button type="button" disabled={pending} onClick={handleDoneAfterUpload}>
                {tCommon("done")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <Tabs
              value={allowLinkExisting ? mode : "new"}
              onValueChange={(v) => {
                if (!allowLinkExisting) return;
                setMode(v === "link" ? "link" : "new");
              }}
            >
              {allowLinkExisting ? (
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="new">{t("newClientTab")}</TabsTrigger>
                  <TabsTrigger value="link">{t("linkClientTab")}</TabsTrigger>
                </TabsList>
              ) : null}
              <TabsContent value="new" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="co-owner-name">{tUnits("client")}</Label>
                    <Input
                      id="co-owner-name"
                      value={name}
                      disabled={pending}
                      required
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="co-owner-phone1">{tUnits("phone1")}</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="co-owner-phone1"
                        dir={phoneLtrInputDir}
                        className={mergePhoneInputClassName("min-w-[12rem] flex-1")}
                        value={phone1}
                        disabled={pending}
                        onChange={(e) => setPhone1(e.target.value)}
                      />
                      <PhoneCountryBadge phone={phone1} />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="co-owner-email">{tCommon("email")}</Label>
                    <Input
                      id="co-owner-email"
                      type="email"
                      dir={phoneLtrInputDir}
                      className={mergePhoneInputClassName()}
                      value={email}
                      disabled={pending}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="co-owner-nid">{tFields("nationalId")}</Label>
                    <Input
                      id="co-owner-nid"
                      value={nationalId}
                      disabled={pending}
                      onChange={(e) => setNationalId(e.target.value)}
                    />
                  </div>
                  <NationalIdUpload
                    unitId={unitId}
                    clientId={null}
                    hasFile={false}
                    canUpload={canUploadNationalId}
                    canManageFiles={canManageNationalIdFile}
                    onExtractedId={handleExtractedNationalId}
                  />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="co-owner-address1">{tClient("address1")}</Label>
                  <Input
                    id="co-owner-address1"
                    value={address1}
                    disabled={pending}
                    onChange={(e) => setAddress1(e.target.value)}
                  />
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="mb-3 text-sm font-medium">
                    {tClient("contacts.additionalTitle")}
                  </p>
                  <ClientContactExtras
                    unitId={unitId}
                    clientName={name}
                    unitCode={unitCode}
                    projectName={projectName}
                    messageTemplate={waMessageTemplate}
                    extraPhones={contactExtras.phones}
                    extraAddresses={contactExtras.addresses}
                    mode="editable"
                    onExtrasChange={setContactExtras}
                  />
                </div>
              </TabsContent>
              <TabsContent value="link" className="space-y-3 pt-3">
                <div className="space-y-2">
                  <Label htmlFor="co-owner-search">{t("searchHint")}</Label>
                  <Input
                    id="co-owner-search"
                    value={searchQuery}
                    disabled={pending}
                    placeholder={t("searchPlaceholder")}
                    onChange={(e) => handleSearchInput(e.target.value)}
                  />
                </div>
                <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                  {searchResults.map((client) => (
                    <li key={client.id}>
                      <button
                        type="button"
                        className={`w-full rounded-md border px-3 py-2 text-start transition-colors ${
                          selectedClientId === client.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:bg-muted/50"
                        }`}
                        disabled={pending}
                        onClick={() => setSelectedClientId(client.id)}
                      >
                        <span className="font-medium">{client.name}</span>
                        {client.nationalId ? (
                          <span className="text-muted-foreground">
                            {" · "}
                            {client.nationalId}
                          </span>
                        ) : null}
                        {client.phone1 ? (
                          <span className="inline-flex flex-wrap items-center gap-1 text-muted-foreground">
                            <span>
                              {" · "}
                              <PhoneLtrText>{client.phone1}</PhoneLtrText>
                            </span>
                            <PhoneCountryBadge phone={client.phone1} />
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                  {searchQuery.trim().length >= 2 && searchResults.length === 0 ? (
                    <p className="text-muted-foreground">{t("noSearchResults")}</p>
                  ) : null}
                </ul>
              </TabsContent>
            </Tabs>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => handleOpenChange(false)}
              >
                {tCommon("cancel")}
              </Button>
              <Button
                type="button"
                disabled={pending || !canSubmit}
                onClick={handleSubmit}
              >
                {t("addCoOwner")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
