import { describe, it, expect } from "vitest";

import { isBlockedSecurityShortcut } from "@/components/security/ClientSecurityGuard";

describe("isBlockedSecurityShortcut", () => {
  it("blocks devtools and view-source shortcuts but not copy or paste", () => {
    expect(
      isBlockedSecurityShortcut({
        key: "c",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(false);

    expect(
      isBlockedSecurityShortcut({
        key: "v",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(false);

    expect(
      isBlockedSecurityShortcut({
        key: "C",
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(true);

    expect(
      isBlockedSecurityShortcut({
        key: "F12",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(true);

    expect(
      isBlockedSecurityShortcut({
        key: "u",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(false);

    expect(
      isBlockedSecurityShortcut({
        key: "p",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(false);

    expect(
      isBlockedSecurityShortcut({
        key: "U",
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(true);

    expect(
      isBlockedSecurityShortcut({
        key: "P",
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
      } as KeyboardEvent)
    ).toBe(true);
  });
});
