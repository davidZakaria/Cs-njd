import { describe, it, expect } from "vitest";

import { readOnlyDisplayInputProps } from "@/lib/ui/read-only-display-input";

describe("readOnlyDisplayInputProps", () => {
  it("uses readOnly (not disabled) when the field is display-only", () => {
    const props = readOnlyDisplayInputProps(false, false);
    expect(props.disabled).toBe(false);
    expect(props.readOnly).toBe(true);
    expect(props.className).toContain("read-only:");
  });

  it("disables only while pending when editable", () => {
    expect(readOnlyDisplayInputProps(true, true).disabled).toBe(true);
    expect(readOnlyDisplayInputProps(true, false).disabled).toBe(false);
    expect(readOnlyDisplayInputProps(true, false).readOnly).toBe(false);
  });
});
