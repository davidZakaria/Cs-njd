import { describe, expect, it } from "vitest";

import {
  isRowServerDrifted,
  resolveRowValueAfterServerChange,
} from "@/lib/cases/synced-row-value";
import {
  clearRowServerDriftForTests,
  hasRowServerDrift,
  setRowServerDrift,
} from "@/lib/live-refresh/row-server-drift";

describe("resolveRowValueAfterServerChange", () => {
  it("re-syncs an untouched row when another user changes the server value", () => {
    const result = resolveRowValueAfterServerChange({
      localValue: "PENDING",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: false,
    });
    expect(result.localValue).toBe("ENGINEERING");
    expect(result.userEdited).toBe(false);
    expect(result.drifted).toBe(false);
  });

  it("keeps the user's choice when the server changes on a row they edited", () => {
    const result = resolveRowValueAfterServerChange({
      localValue: "LEGAL",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: true,
    });
    expect(result.localValue).toBe("LEGAL");
    expect(result.drifted).toBe(true);
  });

  it("does not mark drift when the user reverts to the current server value", () => {
    expect(isRowServerDrifted(true, "PENDING", "PENDING")).toBe(false);
    clearRowServerDriftForTests();
    setRowServerDrift("ticket:t1:status", true);
    expect(hasRowServerDrift()).toBe(true);
    clearRowServerDriftForTests();
    expect(hasRowServerDrift()).toBe(false);
  });
});
