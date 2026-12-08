import { describe, expect, it } from "vitest";

import { ARCHIVE_FILE_KIND_BILINGUAL } from "@/lib/archive-file-request/kind-labels";

describe("archive file kind labels", () => {
  it("includes bilingual Egyptian labels for catalog and legacy kinds", () => {
    expect(ARCHIVE_FILE_KIND_BILINGUAL.POWER_OF_ATTORNEY.ar).toBe("تفويض");
    expect(ARCHIVE_FILE_KIND_BILINGUAL.HANDOVER_RECORD.en).toBe("Handover record");
    expect(ARCHIVE_FILE_KIND_BILINGUAL.PRELIMINARY_CONTRACT.ar).toBe("عقد ابتدائي");
    expect(ARCHIVE_FILE_KIND_BILINGUAL.NATIONAL_ID.en).toBe("National ID");
    expect(ARCHIVE_FILE_KIND_BILINGUAL.NATIONAL_ID.ar).toBe("بطاقة الرقم القومي");
    expect(ARCHIVE_FILE_KIND_BILINGUAL.CONTRACT.en).toBe("Contract");
  });
});