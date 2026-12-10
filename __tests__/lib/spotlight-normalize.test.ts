import { describe, expect, it } from "vitest";

import {
  normalizeArabicPreservingWords,
  normalizeUnitCodeForSearch,
  splitSpotlightNameQueryWords,
} from "@/lib/spotlight/normalize";

describe("spotlight normalize", () => {
  describe("normalizeArabicPreservingWords", () => {
    it("normalizes alef variants but keeps word boundaries", () => {
      expect(normalizeArabicPreservingWords("أحمد علي")).toBe("احمد علي");
      expect(splitSpotlightNameQueryWords("احمد")).toEqual(["احمد"]);
    });

    it("strips tashkeel and tatweel", () => {
      expect(normalizeArabicPreservingWords("مُحَمَّد")).toBe("محمد");
      expect(normalizeArabicPreservingWords("تـجـربة")).toBe("تجربه");
    });

    it("collapses extra whitespace", () => {
      expect(normalizeArabicPreservingWords("  نصر   الله  ")).toBe("نصر الله");
    });
  });

  describe("normalizeUnitCodeForSearch", () => {
    it("strips brackets, punctuation, and spaces", () => {
      expect(normalizeUnitCodeForSearch("(H1)(3-1s)")).toBe("h131s");
      expect(normalizeUnitCodeForSearch("B/12")).toBe("b12");
      expect(normalizeUnitCodeForSearch("R2-11")).toBe("r211");
    });

    it("lowercases and converts Arabic-Indic digits", () => {
      expect(normalizeUnitCodeForSearch("(H١)(٣-١s)")).toBe("h131s");
    });

    it("handles dotted codes", () => {
      expect(normalizeUnitCodeForSearch("GA.12.A")).toBe("ga12a");
    });
  });
});