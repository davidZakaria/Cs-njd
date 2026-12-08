import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }
  const record = value as Record<string, unknown>;
  const keys: string[] = [];
  for (const [key, child] of Object.entries(record)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      keys.push(...flattenKeys(child, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

function loadMessages(locale: "en" | "ar") {
  const file = path.join(process.cwd(), "messages", `${locale}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
}

describe("messages locale keys", () => {
  it("keeps EN and AR key paths aligned", () => {
    const enKeys = flattenKeys(loadMessages("en"));
    const arKeys = flattenKeys(loadMessages("ar"));
    expect(arKeys).toEqual(enKeys);
  });
});