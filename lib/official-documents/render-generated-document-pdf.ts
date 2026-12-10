import type { OfficialDocumentType } from "@prisma/client";

import { buildOfficialHandoverFieldValues } from "@/lib/official-documents/handover/field-values";
import {
  handoverDraftIsLegacyGenericPlaceholder,
  OFFICIAL_GENERATED_DOCUMENT_LOCALE,
  usesOfficialHandoverLegalMasters,
} from "@/lib/official-documents/handover/document-locale";
import { validateOfficialHandoverDraftStructure } from "@/lib/official-documents/handover/draft-body-structure";
import {
  listMissingFieldsInBody,
  officialHandoverMissingFieldLabel,
} from "@/lib/official-documents/handover/missing-fields-ui";
import { renderOfficialHandoverRecordPdf } from "@/lib/official-documents/handover/render-pdf";
import { resolveOfficialDocumentGenerationContext } from "@/lib/official-documents/draft-context";
import { renderOfficialDocumentPdf } from "@/lib/official-documents/render-pdf";
import { getCompanyProfileSettings } from "@/lib/system/settings-store";
import type { HandoverTemplateKey } from "@/lib/print/handover-templates/types";

function formatHandoverMissingFieldsMessage(
  keys: string[],
  locale: string
): string {
  const labels = keys.map((key) => officialHandoverMissingFieldLabel(key, locale));
  return locale === "ar"
    ? `لا يمكن إنشاء PDF — أكمل الحقول التالية: ${labels.join("؛ ")}`
    : `Cannot generate PDF — complete the following fields: ${labels.join("; ")}`;
}

export type RenderOfficialGeneratedPdfInput = {
  documentType: OfficialDocumentType;
  title: string;
  templateLocale: string;
  handoverTemplateKey: HandoverTemplateKey | null;
  savedBody: string;
  watermarkDraft: boolean;
  ctx: Extract<
    Awaited<ReturnType<typeof resolveOfficialDocumentGenerationContext>>,
    { ok: true }
  >;
};

export type RenderOfficialGeneratedPdfResult =
  | { ok: true; pdfBytes: Uint8Array; handoverTemplateKey: HandoverTemplateKey | null }
  | { ok: false; error: string };

export async function renderOfficialGeneratedDocumentPdf(
  input: RenderOfficialGeneratedPdfInput
): Promise<RenderOfficialGeneratedPdfResult> {
  const handoverTemplateKey =
    input.handoverTemplateKey ?? input.ctx.handoverTemplateKey;

  const usesOfficialHandoverPdf =
    usesOfficialHandoverLegalMasters({
      documentType: input.documentType,
      projectName: input.ctx.mergeUnit.project.name,
    }) && Boolean(handoverTemplateKey);

  if (
    usesOfficialHandoverLegalMasters({
      documentType: input.documentType,
      projectName: input.ctx.mergeUnit.project.name,
    }) &&
    !handoverTemplateKey
  ) {
    return { ok: false, error: "Could not resolve handover template variant for this unit" };
  }

  const missingInBody = listMissingFieldsInBody(input.savedBody);
  if (missingInBody.length > 0) {
    return {
      ok: false,
      error: formatHandoverMissingFieldsMessage(
        missingInBody,
        usesOfficialHandoverPdf ? "ar" : input.templateLocale
      ),
    };
  }

  if (usesOfficialHandoverPdf && handoverDraftIsLegacyGenericPlaceholder(input.savedBody)) {
    return {
      ok: false,
      error:
        "Save the official Arabic handover text before generating (legacy English placeholder still in editor).",
    };
  }

  if (usesOfficialHandoverPdf && handoverTemplateKey) {
    const structure = validateOfficialHandoverDraftStructure({
      templateKey: handoverTemplateKey,
      draftBody: input.savedBody,
    });
    if (!structure.ok) {
      return { ok: false, error: structure.error };
    }
  }

  const companyProfile = await getCompanyProfileSettings();
  const handoverFields = usesOfficialHandoverPdf
    ? buildOfficialHandoverFieldValues(input.ctx.mergeUnit, "ar").handoverFields
    : null;

  try {
    const pdfBytes = usesOfficialHandoverPdf
      ? await renderOfficialHandoverRecordPdf({
          templateKey: handoverTemplateKey as HandoverTemplateKey,
          fields: handoverFields!,
          companyAddress: companyProfile.address,
          watermarkDraft: input.watermarkDraft,
          draftBody: input.savedBody,
        })
      : await renderOfficialDocumentPdf({
          title: input.title,
          bodyTemplate: input.savedBody,
          fields: {},
          locale: OFFICIAL_GENERATED_DOCUMENT_LOCALE,
          watermarkDraft: input.watermarkDraft,
          bodyIsFinal: true,
        });
    return { ok: true, pdfBytes, handoverTemplateKey };
  } catch (error) {
    console.error("Official document PDF render failed", error);
    return {
      ok: false,
      error: usesOfficialHandoverPdf
        ? "Handover PDF engine failed (Chromium). Contact support — do not use the generic template."
        : "PDF generation failed",
    };
  }
}