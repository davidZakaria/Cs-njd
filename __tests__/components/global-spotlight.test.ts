import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { shouldApplySpotlightSearchResult } from "@/lib/spotlight/search-controller";

describe("GlobalSpotlight safeguards", () => {
  it("ignores stale spotlight responses when a newer request exists", () => {
    expect(shouldApplySpotlightSearchResult(1, 2)).toBe(false);
    expect(shouldApplySpotlightSearchResult(2, 2)).toBe(true);
  });

  it("disables cmdk client filtering so server matches are not hidden", () => {
    const source = readFileSync(
      path.join(process.cwd(), "components/layout/global-spotlight.tsx"),
      "utf8"
    );
    expect(source).toContain("shouldFilter={false}");

    const commandSource = readFileSync(
      path.join(process.cwd(), "components/ui/command.tsx"),
      "utf8"
    );
    expect(commandSource).toContain("shouldFilter={shouldFilter}");
  });
});