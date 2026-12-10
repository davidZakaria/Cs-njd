"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { generatedDocumentPdfPath } from "@/lib/official-documents/generated-document-disposition";
import { printInlinePdfInHiddenIframe } from "@/lib/official-documents/print-inline-pdf";

type Props = {
  unitId: string;
  documentId: string;
};

export function GeneratedDocumentActions({ unitId, documentId }: Props) {
  const t = useTranslations("officialDocuments");

  const inlineUrl = generatedDocumentPdfPath(unitId, documentId, "inline");
  const downloadUrl = generatedDocumentPdfPath(unitId, documentId, "attachment");

  const handlePrint = useCallback(() => {
    printInlinePdfInHiddenIframe(inlineUrl);
  }, [inlineUrl]);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        render={
          <a
            href={inlineUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-official-generated-document-preview-id={documentId}
          />
        }
      >
        {t("preview")}
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handlePrint}
        data-official-generated-document-print-id={documentId}
      >
        {t("print")}
      </Button>
      <Button
        size="sm"
        render={
          <a
            href={downloadUrl}
            data-official-generated-document-id={documentId}
          />
        }
      >
        {t("downloadPdf")}
      </Button>
    </>
  );
}