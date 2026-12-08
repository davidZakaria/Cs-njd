import { describe, it, expect } from "vitest";

import {
  isCoOwnerNationalIdDirty,
  shouldPersistNationalIdOnDialogClose,
} from "@/lib/units/co-owner-dialog-national-id";

describe("co-owner dialog national ID close", () => {
  it("detects dirty national ID after post-add step", () => {
    expect(isCoOwnerNationalIdDirty("29901011234567", "")).toBe(true);
    expect(isCoOwnerNationalIdDirty(" 123 ", "123")).toBe(false);
  });

  it("requires persist on close only when client exists and field is dirty", () => {
    expect(
      shouldPersistNationalIdOnDialogClose(null, "29901011234567", "")
    ).toBe(false);
    expect(
      shouldPersistNationalIdOnDialogClose("client-1", "123", "123")
    ).toBe(false);
    expect(
      shouldPersistNationalIdOnDialogClose("client-1", "29901011234567", "")
    ).toBe(true);
  });
});
