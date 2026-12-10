import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace: string) => {
    const t = (key: string, values?: Record<string, string>) => {
      if (values?.type) return `${key}:${values.type}`;
      return `${namespace}.${key}`;
    };
    return t;
  },
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: React.ReactNode;
  }) => React.createElement("a", { href, ...props }, children),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/lib/actions/official-documents", () => ({
  generateOfficialDocumentAction: vi.fn(),
  issueFinalOfficialDocumentAction: vi.fn(),
  applyOfficialHandoverVariantAction: vi.fn(),
  getOfficialDocumentTextDraftAction: vi.fn(),
  prepareOfficialDocumentTextDraftAction: vi.fn(),
  saveOfficialDocumentTextDraftAction: vi.fn(),
}));

vi.mock("@/lib/actions/unit-clients", () => ({
  convertMergedHandoverOwnerToCoOwner: vi.fn(),
}));

vi.mock("@/lib/actions/unit-requests", () => ({
  cancelUnitRequestAction: vi.fn(),
  deleteUnitRequestAction: vi.fn(),
}));

describe("UnitOfficialDocumentsPanel enabled document types", () => {
  const baseProps = {
    unitId: "unit-fake-101",
    projectName: "GREEN AVENUE",
    canSplitMergedHandoverOwner: false,
    generatedDocuments: [],
    textDrafts: [],
    boundRequests: [],
    approvedRequests: [],
    canEditDraftText: true,
    canViewDraftText: false,
    canGeneratePdf: true,
    canIssueFinal: false,
    canCreateUnitRequest: false,
  };

  it("defaults to handover record and lists only enabled types in the select", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, baseProps)
    );

    expect(html).toContain("enums.officialDocumentType.HANDOVER_RECORD");
    expect(html).toContain('value="HANDOVER_RECORD"');
    expect(html).not.toContain("enums.officialDocumentType.CONTRACT_AMENDMENT");
    expect(html).not.toContain("enums.officialDocumentType.FINISHING_CONTRACT_SUMMARY");
    expect(html).not.toContain("enums.officialDocumentType.UNIT_SWAP_ADDENDUM");
    expect(html).not.toContain("noApprovedRequestNotice:");
  });
});