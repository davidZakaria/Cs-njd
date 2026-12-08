import { describe, expect, it } from "vitest";

import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";

function collectLeafKeys(
  value: unknown,
  prefix = ""
): string[] {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return Object.keys(record).flatMap((key) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return collectLeafKeys(record[key], path);
    });
  }
  return [prefix];
}

describe("messages locale key parity", () => {
  it("ar and en have the same leaf keys", () => {
    const arKeys = new Set(collectLeafKeys(arMessages));
    const enKeys = new Set(collectLeafKeys(enMessages));

    const missingInAr = [...enKeys].filter((k) => !arKeys.has(k)).sort();
    const missingInEn = [...arKeys].filter((k) => !enKeys.has(k)).sort();

    expect(
      { missingInAr, missingInEn },
      `ar/en message keys must match (missingInAr: ${missingInAr.length}, missingInEn: ${missingInEn.length})`
    ).toEqual({ missingInAr: [], missingInEn: [] });
  });
});