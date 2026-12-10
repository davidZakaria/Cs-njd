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

describe("UnitOfficialDocumentsPanel", () => {
  const baseProps = {
    unitId: "unit-1",
    projectName: "GREEN AVENUE",
    canSplitMergedHandoverOwner: false,
    generatedDocuments: [],
    textDrafts: [],
    boundRequests: [],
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

  it("shows cancel and delete on bound request cards when permitted", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: true,
        canViewDraftText: false,
        canGeneratePdf: true,
        canCreateUnitRequest: false,
        boundRequests: [
          {
            id: "req-open",
            type: UnitRequestType.GRACE_PERIOD_ANNEX,
            status: "PENDING",
            submittedAt: new Date("2026-01-15T00:00:00.000Z"),
            updatedAt: new Date("2026-01-16T00:00:00.000Z"),
            description: "Grace extension",
            canCancel: true,
            canDelete: true,
          },
        ],
        textDrafts: [
          {
            id: "draft-1",
            documentType: "GRACE_PERIOD_ANNEX",
            templateLocale: "ar",
            title: "Grace annex draft",
            updatedAt: new Date("2026-01-16T00:00:00.000Z"),
            versionCount: 1,
            updatedByName: "Legal User",
            unitRequestId: "req-open",
          },
        ],
      })
    );

    expect(html).toContain("requests.detail.cancel");
    expect(html).toContain("requests.detail.delete");
    expect(html).toContain("Grace annex draft");
    expect(html).toContain("enums.unitRequestStatus.PENDING");
  });

  it("hides cancel and delete when bound request permissions are false", async () => {
    const { UnitOfficialDocumentsPanel } = await import(
      "@/components/units/unit-official-documents-panel"
    );

    const html = renderToString(
      React.createElement(UnitOfficialDocumentsPanel, {
        ...baseProps,
        canEditDraftText: false,
        canViewDraftText: true,
        canGeneratePdf: false,
        canCreateUnitRequest: false,
        boundRequests: [
          {
            id: "req-closed",
            type: UnitRequestType.HANDOVER_APPOINTMENT,
            status: "APPROVED",
            submittedAt: new Date("2026-01-15T00:00:00.000Z"),
            updatedAt: new Date("2026-01-16T00:00:00.000Z"),
            description: null,
            canCancel: false,
            canDelete: false,
          },
        ],
        textDrafts: [
          {
            id: "draft-handover",
            documentType: "HANDOVER_RECORD",
            templateLocale: "ar",
            title: "Handover draft",
            updatedAt: new Date("2026-01-16T00:00:00.000Z"),
            versionCount: 2,
            updatedByName: "Legal User",
            unitRequestId: "req-closed",
          },
        ],
      })
    );

    expect(html).not.toContain("requests.detail.cancel");
    expect(html).not.toContain("requests.detail.delete");
    expect(html).toContain("Handover draft");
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
        canCreateUnitRequest: true,
      })
    );

    expect(html).toContain("noApprovedRequestNotice:");
    expect(html).toContain("createRequestType:");
    expect(html).not.toContain("officialDocuments.viewOnlyHint");
    expect(html).not.toContain("officialDocuments.editText");
  });
});
