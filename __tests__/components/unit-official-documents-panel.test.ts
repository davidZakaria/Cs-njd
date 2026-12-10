import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UnitRequestType } from "@prisma/client";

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
  }) =>
    React.createElement("a", { href, ...props }, children),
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

describe("UnitOfficialDocumentsPanel", () => {
  const baseProps = {
    unitId: "unit-1",
    projectName: "GREEN AVENUE",
    canSplitMergedHandoverOwner: false,
    generatedDocuments: [],
    textDrafts: [],
    approvedRequests: [],
  };

  it("shows empty-state notice and disables edit when no approved request exists", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: true,
        canViewDraftText: false,
        canGeneratePdf: true,
        canIssueFinal: false,
        canCreateUnitRequest: true,
      })
    );

    expect(html).toContain("noApprovedRequestNotice:");
    expect(html).toContain("createRequestType:");
    expect(html).toContain('href="/requests?unitId=unit-1&amp;type=GRACE_PERIOD_ANNEX"');
    expect(html).toContain("data-disabled");
  });

  it("shows legal guidance instead of create button when user cannot create requests", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: true,
        canViewDraftText: false,
        canGeneratePdf: true,
        canIssueFinal: false,
        canCreateUnitRequest: false,
      })
    );

    expect(html).toContain("askCsToCreateRequest:");
    expect(html).not.toContain("createRequestType:");
  });

  it("enables edit when a matching approved request is available", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: true,
        canViewDraftText: false,
        canGeneratePdf: true,
        canIssueFinal: false,
        canCreateUnitRequest: false,
        approvedRequests: [
          {
            id: "req-1",
            type: UnitRequestType.GRACE_PERIOD_ANNEX,
            status: "APPROVED",
            submittedAt: new Date("2026-01-15T00:00:00.000Z"),
            updatedAt: new Date("2026-01-16T00:00:00.000Z"),
            description: "Grace extension",
          },
        ],
      })
    );

    expect(html).toContain("Grace extension");
    expect(html).toContain("officialDocuments.editText");
    expect(html).not.toContain("noApprovedRequestNotice:");
  });

  it("renders preview, print, and download actions on generated document rows", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: false,
        canViewDraftText: true,
        canGeneratePdf: false,
        canIssueFinal: false,
        canCreateUnitRequest: false,
        generatedDocuments: [
          {
            id: "doc-762",
            displayName: "Handover Record — 762",
            documentType: "HANDOVER_RECORD",
            templateVersion: 1,
            templateLocale: "ar",
            generatedAt: new Date("2026-01-15T00:00:00.000Z"),
            signedCopyOnFileAt: null,
            isFinal: false,
            issuedAt: null,
            issuedBy: null,
            canIssueFinalFromRow: false,
            generatedBy: { name: "David Sami" },
          },
        ],
      })
    );

    expect(html).toContain("officialDocuments.preview");
    expect(html).toContain("officialDocuments.print");
    expect(html).toContain("officialDocuments.downloadPdf");
    expect(html).toContain(
      "/api/units/unit-1/generated-documents/doc-762?disposition=inline"
    );
    expect(html).toContain("/api/units/unit-1/generated-documents/doc-762");
    expect(html).toContain('data-official-generated-document-id="doc-762"');
    expect(html).toContain('data-official-generated-document-preview-id="doc-762"');
    expect(html).toContain('data-official-generated-document-print-id="doc-762"');
  });

  it("shows create-request guidance for CS view-only users who can create requests", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: false,
        canViewDraftText: true,
        canGeneratePdf: false,
        canIssueFinal: false,
        canCreateUnitRequest: true,
      })
    );

    expect(html).toContain("noApprovedRequestNotice:");
    expect(html).toContain("createRequestType:");
    expect(html).not.toContain("officialDocuments.viewOnlyHint");
    expect(html).not.toContain("officialDocuments.editText");
  });

  it("shows issue final on draft rows for management and final badge on final rows", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: true,
        canViewDraftText: false,
        canGeneratePdf: true,
        canIssueFinal: true,
        canCreateUnitRequest: false,
        generatedDocuments: [
          {
            id: "doc-draft",
            displayName: "Handover — 762 (draft)",
            documentType: "HANDOVER_RECORD",
            templateVersion: 1,
            templateLocale: "ar",
            generatedAt: new Date("2026-01-15T00:00:00.000Z"),
            signedCopyOnFileAt: null,
            isFinal: false,
            issuedAt: null,
            issuedBy: null,
            canIssueFinalFromRow: true,
            generatedBy: { name: "Legal User" },
          },
          {
            id: "doc-final",
            displayName: "Handover — 762 (final)",
            documentType: "HANDOVER_RECORD",
            templateVersion: 1,
            templateLocale: "ar",
            generatedAt: new Date("2026-01-16T00:00:00.000Z"),
            signedCopyOnFileAt: null,
            isFinal: true,
            issuedAt: new Date("2026-01-16T12:00:00.000Z"),
            issuedBy: { name: "Mgmt User" },
            canIssueFinalFromRow: false,
            generatedBy: { name: "Legal User" },
          },
        ],
      })
    );

    expect(html).toContain("officialDocuments.draftWatermark");
    expect(html).toContain("officialDocuments.issueFinalVersion");
    expect(html).toContain('data-official-generated-document-issue-final-id="doc-draft"');
    expect(html).toContain("officialDocuments.finalBadge");
    expect(html).toContain("officialDocuments.issuedByLine");
    expect(html).not.toContain('data-official-generated-document-issue-final-id="doc-final"');
  });
});
