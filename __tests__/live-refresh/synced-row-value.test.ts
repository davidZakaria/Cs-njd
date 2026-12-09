import { describe, expect, it } from "vitest";

import {
  hasUnsavedRowValueDiff,
  resolveRowValueAfterServerChange,
} from "@/lib/cases/synced-row-value";
import { createDirtyTracker, isUserBusy } from "@/lib/live-refresh/live-refresh";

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
  });

  it("keeps the user's choice when the server changes on a row they edited", () => {
    const result = resolveRowValueAfterServerChange({
      localValue: "LEGAL",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: true,
    });
    expect(result.localValue).toBe("LEGAL");
    expect(result.userEdited).toBe(true);
  });

  it("clears userEdited when the user's local value matches the current server value", () => {
    const afterRefresh = resolveRowValueAfterServerChange({
      localValue: "ENGINEERING",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: true,
    });
    expect(afterRefresh.localValue).toBe("ENGINEERING");
    expect(afterRefresh.userEdited).toBe(false);
    expect(hasUnsavedRowValueDiff("ENGINEERING", "ENGINEERING")).toBe(false);
  });
});

describe("PR 80 repro: edited row must not freeze page-wide refresh", () => {
  it("simulates Pending→Legal edit, external Engineering, user picks Engineering, then Resolved arrives", () => {
    let local = "PENDING";
    let server = "PENDING";
    let previousServer = "PENDING";

    local = "LEGAL";
    expect(local !== previousServer).toBe(true);

    server = "ENGINEERING";
    const afterExternal = resolveRowValueAfterServerChange({
      localValue: local,
      previousServerValue: previousServer,
      nextServerValue: server,
      userEdited: local !== previousServer,
    });
    local = afterExternal.localValue;
    previousServer = server;
    expect(local).toBe("LEGAL");
    expect(afterExternal.userEdited).toBe(true);

    local = "ENGINEERING";
    server = "ENGINEERING";
    const afterMatch = resolveRowValueAfterServerChange({
      localValue: local,
      previousServerValue: previousServer,
      nextServerValue: server,
      userEdited: local !== previousServer,
    });
    local = afterMatch.localValue;
    previousServer = server;
    expect(afterMatch.userEdited).toBe(false);

    server = "RESOLVED";
    const afterResolved = resolveRowValueAfterServerChange({
      localValue: local,
      previousServerValue: previousServer,
      nextServerValue: server,
      userEdited: local !== previousServer,
    });
    expect(afterResolved.localValue).toBe("RESOLVED");
    expect(afterResolved.userEdited).toBe(false);
  });

  it("does not pause live refresh for an unsaved row value diff (Executive uses the same hook)", () => {
    expect(
      isUserBusy(
        { activeElement: null, querySelector: () => null, querySelectorAll: () => [] },
        createDirtyTracker(),
        1
      )
    ).toBe(false);
  });
});

describe("edited row survives refresh while other rows update", () => {
  it("adopts new server data on untouched rows during the same refresh tick", () => {
    const untouched = resolveRowValueAfterServerChange({
      localValue: "PENDING",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: false,
    });
    const edited = resolveRowValueAfterServerChange({
      localValue: "LEGAL",
      previousServerValue: "PENDING",
      nextServerValue: "ENGINEERING",
      userEdited: true,
    });
    expect(untouched.localValue).toBe("ENGINEERING");
    expect(edited.localValue).toBe("LEGAL");
  });
});
