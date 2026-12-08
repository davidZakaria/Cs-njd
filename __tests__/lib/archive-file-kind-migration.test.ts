import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("archive file kind migration", () => {
  it("is additive only and does not remap legacy enum values", () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        "prisma/migrations/20261208120000_archive_request_document_kinds/migration.sql"
      ),
      "utf8"
    );
    expect(sql).toMatch(/ADD VALUE IF NOT EXISTS/i);
    expect(sql).not.toMatch(/DROP TYPE/i);
    expect(sql).not.toMatch(/ArchiveFileKind_new/i);
    expect(sql).not.toMatch(/USING\s*\(/i);
    expect(sql).not.toMatch(/NATIONAL_ID/i);
  });
});