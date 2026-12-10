/** Visible label on handover draft PDFs only (Chromium HTML watermark). */
export const HANDOVER_DRAFT_WATERMARK_LABEL_AR = "مسودة";

export function handoverDraftWatermarkHtml(watermarkDraft: boolean): string {
  if (!watermarkDraft) return "";
  return `<div class="watermark" aria-hidden="true">${HANDOVER_DRAFT_WATERMARK_LABEL_AR}</div>`;
}