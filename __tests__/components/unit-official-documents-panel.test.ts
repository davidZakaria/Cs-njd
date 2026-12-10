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

describe("UnitOfficialDocumentsPanel", () => {
  const baseProps = {
    unitId: "unit-1",
    projectName: "GREEN AVENUE",
    canSplitMergedHandoverOwner: false,
    generatedDocuments: [],
    textDrafts: [],
    approvedRequests: [],
  };

  it("enables handover edit without an approved request when only handover is enabled", async () => {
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

    expect(html).toContain("officialDocuments.editText");
    expect(html).not.toContain("noApprovedRequestNotice:");
    expect(html).not.toContain('type=GRACE_PERIOD_ANNEX');
  });

  it("keeps grace-period annex request prefill available while handover is default", async () => {
    const { ENABLED_OFFICIAL_DOCUMENT_TYPES } = await import(
      "@/lib/official-documents/enabled-document-types"
    );
    const { buildPrefilledCreateUnitRequestHref } = await import(
      "@/lib/official-documents/approved-request-option"
    );

    expect(ENABLED_OFFICIAL_DOCUMENT_TYPES).toContain("GRACE_PERIOD_ANNEX");
    expect(
      buildPrefilledCreateUnitRequestHref({
        unitId: baseProps.unitId,
        requestType: UnitRequestType.GRACE_PERIOD_ANNEX,
      })
    ).toBe("/requests?unitId=unit-1&type=GRACE_PERIOD_ANNEX");
  });

  it("hides edit controls for CS view-only users", async () => {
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

    expect(html).not.toContain("officialDocuments.editText");
    expect(html).not.toContain("noApprovedRequestNotice:");
  });
});
