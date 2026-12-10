import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";

const mockAuth = vi.fn();
const mockFindFirst = vi.fn();
const mockServe = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    unitGeneratedDocument: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
    },
  },
}));

vi.mock("@/lib/storage/serve-stored-object", () => ({
  serveStoredObjectResponse: (...args: unknown[]) => mockServe(...args),
}));

describe("GET /api/units/[unitId]/generated-documents/[documentId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockServe.mockResolvedValue(new Response("pdf"));
  });

  it("rejects unauthenticated users", async () => {
    mockAuth.mockResolvedValue(null);
    const { GET } = await import(
      "@/app/api/units/[unitId]/generated-documents/[documentId]/route"
    );

    const res = await GET(new Request("http://localhost/api/x"), {
      params: Promise.resolve({ unitId: "u1", documentId: "d1" }),
    });

    expect(res.status).toBe(401);
    expect(mockServe).not.toHaveBeenCalled();
  });

  it("rejects roles that cannot view official documents", async () => {
    mockAuth.mockResolvedValue({ user: { role: Role.COMMUNITY_MANAGEMENT } });
    const { GET } = await import(
      "@/app/api/units/[unitId]/generated-documents/[documentId]/route"
    );

    const res = await GET(new Request("http://localhost/api/x"), {
      params: Promise.resolve({ unitId: "u1", documentId: "d1" }),
    });

    expect(res.status).toBe(401);
    expect(mockServe).not.toHaveBeenCalled();
  });

  it("serves attachment by default and inline when requested", async () => {
    mockAuth.mockResolvedValue({ user: { role: Role.LEGAL } });
    mockFindFirst.mockResolvedValue({
      storedName: "handover.pdf",
      displayName: "Handover Record — 762",
    });

    const { GET } = await import(
      "@/app/api/units/[unitId]/generated-documents/[documentId]/route"
    );

    await GET(
      new Request("http://localhost/api/units/u1/generated-documents/d1"),
      { params: Promise.resolve({ unitId: "u1", documentId: "d1" }) }
    );

    expect(mockServe).toHaveBeenCalledWith(
      expect.any(String),
      "Handover Record  762.pdf",
      "application/pdf",
      { disposition: "attachment" }
    );

    await GET(
      new Request(
        "http://localhost/api/units/u1/generated-documents/d1?disposition=inline"
      ),
      { params: Promise.resolve({ unitId: "u1", documentId: "d1" }) }
    );

    expect(mockServe).toHaveBeenLastCalledWith(
      expect.any(String),
      "Handover Record  762.pdf",
      "application/pdf",
      { disposition: "inline" }
    );
  });
});