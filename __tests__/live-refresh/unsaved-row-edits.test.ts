import { afterEach, describe, expect, it } from "vitest";

import { createDirtyTracker, isUserBusy } from "@/lib/live-refresh/live-refresh";
import {
  hasUnsavedRowEdits,
  resetUnsavedRowEditsForTests,
  setUnsavedRowEdit,
} from "@/lib/live-refresh/unsaved-row-edits";

describe("unsaved row edit registry", () => {
  afterEach(() => {
    resetUnsavedRowEditsForTests();
  });

  it("marks and unmarks a row key", () => {
    expect(hasUnsavedRowEdits()).toBe(false);
    setUnsavedRowEdit("ticket:t1:status", true);
    expect(hasUnsavedRowEdits()).toBe(true);
    setUnsavedRowEdit("ticket:t1:status", false);
    expect(hasUnsavedRowEdits()).toBe(false);
  });

  it("clears on simulated unmount", () => {
    setUnsavedRowEdit("ticket:t1:status", true);
    setUnsavedRowEdit("ticket:t1:status", false);
    expect(hasUnsavedRowEdits()).toBe(false);
  });
});

describe("app update auto-reload busy (unsaved row pick)", () => {
  const doc = {
    activeElement: { tagName: "BODY" },
    querySelector: () => null,
  };

  afterEach(() => {
    resetUnsavedRowEditsForTests();
  });

  it("is not busy via isUserBusy alone when only a row pick is unsaved", () => {
    setUnsavedRowEdit("ticket:t1:status", true);
    expect(isUserBusy(doc, createDirtyTracker(), 1)).toBe(false);
  });

  it("is busy for auto-reload when a row pick is unsaved", () => {
    setUnsavedRowEdit("ticket:t1:status", true);
    const busy =
      isUserBusy(doc, createDirtyTracker(), 1) || hasUnsavedRowEdits();
    expect(busy).toBe(true);
  });
});
