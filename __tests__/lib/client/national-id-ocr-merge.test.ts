import { describe, it, expect } from "vitest";

import { mergeOcrNationalId } from "@/lib/client/national-id-ocr-merge";

describe("mergeOcrNationalId", () => {
  it("fills an empty field from OCR", () => {
    expect(mergeOcrNationalId("", "29901011234567")).toBe("29901011234567");
  });

  it("does not overwrite a value the agent already entered", () => {
    expect(mergeOcrNationalId("  123  ", "29901011234567")).toBe("  123  ");
  });
});
