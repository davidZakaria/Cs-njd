import type { ArchiveFileKind } from "@prisma/client";

import {
  ARCHIVE_FILE_KIND_LEGACY_ORDERED,
  ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED,
} from "@/lib/archive-request/document-kinds";

/** Bilingual labels aligned with messages `enums.archiveFileKind.*`. */
export const ARCHIVE_FILE_KIND_BILINGUAL: Record<
  ArchiveFileKind,
  { en: string; ar: string }
> = {
  CONTRACT: { en: "Contract", ar: "عقد" },
  NATIONAL_ID: { en: "National ID", ar: "بطاقة الرقم القومي" },
  ANNEX: { en: "Annex", ar: "ملحق" },
  RECEIPT: { en: "Receipt", ar: "إيصال" },
  OTHER: { en: "Other", ar: "أخرى" },
  PRELIMINARY_CONTRACT: { en: "Preliminary contract", ar: "عقد ابتدائي" },
  FINAL_CONTRACT: { en: "Final contract", ar: "عقد نهائي" },
  CONTRACT_ANNEX: { en: "Contract annex (if any)", ar: "ملحق للعقد (إن وجد)" },
  HANDOVER_RECORD: { en: "Handover record", ar: "محضر استلام" },
  FINISHING_CONTRACT: {
    en: "Finishing contract (if any)",
    ar: "عقد تشطيب (إن وجد)",
  },
  FINISHING_SPECIFICATIONS: {
    en: "Finishing specifications (if any)",
    ar: "مواصفات تشطيب (إن وجد)",
  },
  ENGINEERING_MODIFICATION: {
    en: "Engineering modification",
    ar: "تعديل هندسي",
  },
  POWER_OF_ATTORNEY: { en: "Power of attorney", ar: "تفويض" },
};

const DISPLAY_ORDER: ArchiveFileKind[] = [
  ...ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED,
  ...ARCHIVE_FILE_KIND_LEGACY_ORDERED.filter(
    (k) => !ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED.includes(k)
  ),
];

export function archiveFileKindLabel(
  kind: ArchiveFileKind,
  locale: "en" | "ar"
): string {
  return ARCHIVE_FILE_KIND_BILINGUAL[kind][locale];
}

export function formatArchiveDocumentKindsList(
  kinds: ArchiveFileKind[],
  locale: "en" | "ar"
): string {
  const ordered = DISPLAY_ORDER.filter((k) => kinds.includes(k));
  return ordered
    .map((k) => archiveFileKindLabel(k, locale))
    .join(locale === "ar" ? "، " : ", ");
}