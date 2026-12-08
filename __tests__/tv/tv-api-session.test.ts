import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

describe("readTvApiSession infrastructure errors", () => {
  it("maps Prisma connection errors to unavailable", async () => {
    const { auth } = await import("@/lib/auth");
    vi.mocked(auth).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("timeout", {
        code: "P1001",
        clientVersion: "test",
      })
    );

    const { readTvApiSession } = await import("@/lib/tv/tv-api-session");
    await expect(readTvApiSession()).resolves.toEqual({ kind: "unavailable" });
  });
});