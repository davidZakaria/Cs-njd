import { describe, expect, it, vi, beforeEach } from "vitest";

const mockAuth = vi.fn();
const mockFindFirst = vi.fn();
const mockCreate = vi.fn();
const mockWriteGenerated = vi.fn();
const mockRecordAudit = vi.fn();
const mockRenderGenerated = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/official-documents/audit", () => ({
  recordOfficialDocumentAudit: (...args: unknown[]) => mockRecordAudit(...args),
}));

vi.mock("@/lib/official-documents/storage", () => ({
  buildGeneratedDocumentStoredFilename: () => "handover_final.pdf",
  writeGeneratedDocumentFile: (...args: unknown[]) => mockWriteGenerated(...args),
}));

vi.mock("@/lib/official-documents/render-generated-document-pdf", () => ({
  renderOfficialGeneratedDocumentPdf: (...args: unknown[]) => mockRenderGenerated(...args),
}));

vi.mock("@/lib/official-documents/draft-context", () => ({
  resolveOfficialDocumentGenerationContext: vi.fn().mockResolvedValue({
    ok: true,
    unit: { id: "unit-1", unitCode: "762" },
    mergeUnit: { project: { name: "GREEN AVENUE" } },
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    unitGeneratedDocument: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
      create: (...args: unknown[]) => mockCreate(...args),
    },
    officialDocumentTextDraft: {
      findFirst: vi.fn().mockResolvedValue({
        id: "draft-1",
        unitId: "unit-1",
        documentType: "HANDOVER_RECORD",
        title: "محضر التسليم",
        templateLocale: "ar",
        handoverTemplateKey: "green-avenue",
        unitRequestId: null,
      }),
    },
    unitRequest: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

const fakePdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

const sourceDraftDoc = {
  id: "draft-pdf-1",
  unitId: "unit-1",
  isFinal: false,
  documentType: "HANDOVER_RECORD",
  templateId: "tpl-1",
  templateVersion: 1,
  templateLocale: "ar",
  unitRequestId: null,
  textDraftId: "draft-1",
  textDraftVersionId: "ver-1",
  generatedById: "user-legal",
  textDraftVersion: { id: "ver-1", body: "saved arabic body" },
  finalizedFinals: [],
};

describe("issueFinalOfficialDocumentAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRenderGenerated.mockResolvedValue({
      ok: true,
      pdfBytes: fakePdf,
      handoverTemplateKey: "green-avenue",
    });
    mockCreate.mockResolvedValue({ id: "final-pdf-1" });
    mockFindFirst.mockImplementation(async (args: { where?: { id?: string } }) => {
      if (args?.where?.id === "draft-pdf-1") return sourceDraftDoc;
      if (args?.where?.id === "final-existing") {
        return { ...sourceDraftDoc, id: "final-existing", isFinal: true, finalizedFinals: [] };
      }
      if (args?.where?.id === "already-issued") {
        return {
          ...sourceDraftDoc,
          id: "already-issued",
          finalizedFinals: [{ id: "prior-final" }],
        };
      }
      return null;
    });
  });

  it("denies Legal, CS agent, and Community management", async () => {
    const { issueFinalOfficialDocumentAction } = await import(
      "@/lib/actions/official-documents"
    );

    for (const role of ["LEGAL", "CS_AGENT", "COMMUNITY_MANAGEMENT"] as const) {
      mockAuth.mockResolvedValue({ user: { id: "u1", role } });
      const result = await issueFinalOfficialDocumentAction({
        unitId: "unit-1",
        generatedDocumentId: "draft-pdf-1",
      });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error).toBe("Unauthorized");
    }
    expect(mockRenderGenerated).not.toHaveBeenCalled();
  });

  it("allows Management and SUPER_ADMIN to issue finals without watermark", async () => {
    const { issueFinalOfficialDocumentAction } = await import(
      "@/lib/actions/official-documents"
    );

    for (const role of ["MANAGEMENT", "SUPER_ADMIN"] as const) {
      vi.clearAllMocks();
      mockRenderGenerated.mockResolvedValue({
        ok: true,
        pdfBytes: fakePdf,
        handoverTemplateKey: "green-avenue",
      });
      mockCreate.mockResolvedValue({ id: "final-pdf-1" });
      mockFindFirst.mockResolvedValue(sourceDraftDoc);
      mockAuth.mockResolvedValue({ user: { id: "mgr-1", role } });

      const result = await issueFinalOfficialDocumentAction({
        unitId: "unit-1",
        generatedDocumentId: "draft-pdf-1",
      });
      expect(result.success).toBe(true);
      expect(mockRenderGenerated).toHaveBeenCalledWith(
        expect.objectContaining({ watermarkDraft: false, savedBody: "saved arabic body" })
      );
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isFinal: true,
            issuedById: "mgr-1",
            finalizedFromId: "draft-pdf-1",
          }),
        })
      );
      expect(mockRecordAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: "ISSUE_FINAL" })
      );
    }
  });

  it("blocks issuing from an already-final row", async () => {
    const { issueFinalOfficialDocumentAction } = await import(
      "@/lib/actions/official-documents"
    );
    mockAuth.mockResolvedValue({ user: { id: "mgr-1", role: "MANAGEMENT" } });
    const result = await issueFinalOfficialDocumentAction({
      unitId: "unit-1",
      generatedDocumentId: "final-existing",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("already a final");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("blocks duplicate final issuance from the same draft PDF row", async () => {
    const { issueFinalOfficialDocumentAction } = await import(
      "@/lib/actions/official-documents"
    );
    mockAuth.mockResolvedValue({ user: { id: "mgr-1", role: "MANAGEMENT" } });
    const result = await issueFinalOfficialDocumentAction({
      unitId: "unit-1",
      generatedDocumentId: "already-issued",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("already been issued");
    expect(mockCreate).not.toHaveBeenCalled();
  });
});