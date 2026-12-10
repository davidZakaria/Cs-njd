"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { generatedDocumentPdfPath } from "@/lib/official-documents/generated-document-disposition";

type Props = {
  unitId: string;
  documentId: string;
};

export function GeneratedDocumentActions({ unitId, documentId }: Props) {
  const t = useTranslations("officialDocuments");

  const inlineUrl = generatedDocumentPdfPath(unitId, documentId, "inline");
  const downloadUrl = generatedDocumentPdfPath(unitId, documentId, "attachment");

  const handlePrint = useCallback(() => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText =
      "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
    iframe.src = inlineUrl;

    const remove = () => {
      iframe.remove();
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          throw new Error("Missing iframe window");
        }
        win.focus();
        win.print();
        window.setTimeout(remove, 1000);
      } catch {
        remove();
        window.open(inlineUrl, "_blank", "noopener,noreferrer");
      }
    };

    document.body.appendChild(iframe);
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