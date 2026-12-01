import { beforeEach, describe, expect, it, vi } from "vitest";

const mockAuth = vi.fn();
const mockPrismaUser = {
  findUnique: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
};

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: mockPrismaUser,
  },
}));

const mockVerifyTotp = vi.fn();
vi.mock("@/lib/two-factor", () => ({
  verifyTotp: (...args: unknown[]) => mockVerifyTotp(...args),
  normalizeTotpSecret: (value: string) => value.replace(/\s+/g, ""),
  buildOtpAuthUrl: vi.fn(),
  generateQrDataUrl: vi.fn(),
  generateTwoFactorSecret: vi.fn(),
}));

describe("confirmSetupTwoFactor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "user@test.com" },
    });
  });

  it("returns SETUP_SECRET_CHANGED when admin cleared the secret during enrollment", async () => {
    mockPrismaUser.findUnique.mockResolvedValue({
      twoFactorSecret: null,
      is2FAEnabled: false,
    });

    const { confirmSetupTwoFactor } = await import("@/lib/auth/setup-two-factor");
    const result = await confirmSetupTwoFactor("OLDSECRET", "123456");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("SETUP_SECRET_CHANGED");
    }
    expect(mockVerifyTotp).not.toHaveBeenCalled();
  });

  it("returns SETUP_SECRET_CHANGED when submitted secret no longer matches the database", async () => {
    mockPrismaUser.findUnique.mockResolvedValue({
      twoFactorSecret: "NEWSECRET",
      is2FAEnabled: false,
    });

    const { confirmSetupTwoFactor } = await import("@/lib/auth/setup-two-factor");
    const result = await confirmSetupTwoFactor("OLDSECRET", "123456");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("SETUP_SECRET_CHANGED");
    }
    expect(mockVerifyTotp).not.toHaveBeenCalled();
  });

  it("returns SETUP_ALREADY_ENABLED when enrollment completed before confirm", async () => {
    mockPrismaUser.findUnique.mockResolvedValue({
      email: "user@test.com",
      twoFactorSecret: "BOUNDSECRET",
      is2FAEnabled: true,
    });

    const { confirmSetupTwoFactor } = await import("@/lib/auth/setup-two-factor");
    const result = await confirmSetupTwoFactor("BOUNDSECRET", "123456");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("SETUP_ALREADY_ENABLED");
    }
    expect(mockVerifyTotp).not.toHaveBeenCalled();
  });

});
