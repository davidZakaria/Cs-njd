import type { StoredObjectDisposition } from "@/lib/storage/serve-stored-object";

export function parseGeneratedDocumentDisposition(
  searchParams: URLSearchParams
): StoredObjectDisposition {
  return searchParams.get("disposition") === "inline" ? "inline" : "attachment";
}

export function generatedDocumentPdfPath(
  unitId: string,
  documentId: string,
  disposition: StoredObjectDisposition
): string {
  const base = `/api/units/${unitId}/generated-documents/${documentId}`;
  if (disposition === "inline") {
    return `${base}?disposition=inline`;
  }
  return base;
}