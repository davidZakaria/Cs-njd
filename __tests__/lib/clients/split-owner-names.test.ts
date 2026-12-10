import { describe, expect, it } from "vitest";

import {
  ownerNameHasCoOwnerSeparator,
  splitOwnerNames,
} from "@/lib/clients/split-owner-names";

describe("splitOwnerNames", () => {
  it("returns a single primary when there is no separator", () => {
    expect(splitOwnerNames("أحمد محمد")).toEqual({
      primary: "أحمد محمد",
      coOwners: [],
    });
    expect(splitOwnerNames("Jean-Pierre Dupont")).toEqual({
      primary: "Jean-Pierre Dupont",
      coOwners: [],
    });
  });

  it("splits on / with optional spaces", () => {
    expect(splitOwnerNames("يوسف شنودة / مريم ماهر")).toEqual({
      primary: "يوسف شنودة",
      coOwners: ["مريم ماهر"],
    });
    expect(splitOwnerNames("جوزيف شنوده صليب نصر الله /مريم ماهر وديع يني")).toEqual({
      primary: "جوزيف شنوده صليب نصر الله",
      coOwners: ["مريم ماهر وديع يني"],
    });
  });

  it("splits on backslash and fullwidth slash", () => {
    expect(splitOwnerNames("Owner A\\Owner B")).toEqual({
      primary: "Owner A",
      coOwners: ["Owner B"],
    });
    expect(splitOwnerNames("Owner A／Owner B")).toEqual({
      primary: "Owner A",
      coOwners: ["Owner B"],
    });
  });

  it("keeps order for three or more parts", () => {
    expect(splitOwnerNames("A / B / C")).toEqual({
      primary: "A",
      coOwners: ["B", "C"],
    });
  });

  it("drops empty segments from odd slashes", () => {
    expect(splitOwnerNames("A / / B")).toEqual({
      primary: "A",
      coOwners: ["B"],
    });
    expect(splitOwnerNames("/ A")).toEqual({
      primary: "A",
      coOwners: [],
    });
  });

  it("trims outer whitespace", () => {
    expect(splitOwnerNames("  Ahmed / Sara  ")).toEqual({
      primary: "Ahmed",
      coOwners: ["Sara"],
    });
  });

  it("does not split on ampersand or spaced hyphen", () => {
    const ampersand = splitOwnerNames("Ahmed & Sara");
    expect(ampersand.coOwners).toHaveLength(0);
    expect(ampersand.primary).toBe("Ahmed & Sara");

    const hyphen = splitOwnerNames("Ahmed - Sara");
    expect(hyphen.coOwners).toHaveLength(0);
  });

  it("reports separator presence via ownerNameHasCoOwnerSeparator", () => {
    expect(ownerNameHasCoOwnerSeparator("A / B")).toBe(true);
    expect(ownerNameHasCoOwnerSeparator("solo")).toBe(false);
  });
});