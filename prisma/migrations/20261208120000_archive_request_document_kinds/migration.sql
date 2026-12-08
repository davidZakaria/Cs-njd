-- Archive request document kinds (ordered checklist for archive flows)
CREATE TYPE "ArchiveFileKind_new" AS ENUM (
  'PRELIMINARY_CONTRACT',
  'FINAL_CONTRACT',
  'CONTRACT_ANNEX',
  'HANDOVER_RECORD',
  'FINISHING_CONTRACT',
  'FINISHING_SPECIFICATIONS',
  'ENGINEERING_MODIFICATION',
  'POWER_OF_ATTORNEY',
  'RECEIPT'
);

ALTER TABLE "ArchiveFileRequestItem"
  ALTER COLUMN "fileKind" TYPE "ArchiveFileKind_new"
  USING (
    CASE "fileKind"::text
      WHEN 'CONTRACT' THEN 'FINAL_CONTRACT'
      WHEN 'ANNEX' THEN 'CONTRACT_ANNEX'
      WHEN 'RECEIPT' THEN 'RECEIPT'
      WHEN 'NATIONAL_ID' THEN 'POWER_OF_ATTORNEY'
      WHEN 'OTHER' THEN 'RECEIPT'
      ELSE 'RECEIPT'
    END
  )::"ArchiveFileKind_new";

DROP TYPE "ArchiveFileKind";
ALTER TYPE "ArchiveFileKind_new" RENAME TO "ArchiveFileKind";

ALTER TABLE "UnitRequest" ADD COLUMN "requestedArchiveDocumentKinds" "ArchiveFileKind"[] NOT NULL DEFAULT ARRAY[]::"ArchiveFileKind"[];