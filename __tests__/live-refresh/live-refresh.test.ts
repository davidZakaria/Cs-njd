import { describe, expect, it } from "vitest";

import {
  createDirtyTracker,
  isTypingTarget,
  isUserBusy,
  LIVE_REFRESH_DIRTY_TTL_MS,
  LIVE_REFRESH_INTERVAL_MS,
  LIVE_REFRESH_MAX_IN_FLIGHT_MS,
  LIVE_REFRESH_MIN_GAP_MS,
  shouldLiveRefreshPath,
  shouldRunLiveRefresh,
  type BusyDocumentLike,
  type BusyElementLike,
} from "@/lib/live-refresh/live-refresh";

describe("live refresh interval", () => {
  it("is 15 seconds", () => {
    expect(LIVE_REFRESH_INTERVAL_MS).toBe(15_000);
  });
});

describe("shouldLiveRefreshPath", () => {
  it.each([
    "/en/dashboard",
    "/ar/dashboard",
    "/en/cases",
    "/ar/units",
    "/en/units/abc123",
    "/ar/requests",
    "/en/requests/r1",
    "/en/operations",
    "/en/operations/units/u1",
    "/en/operations/requests/r1",
    "/en/executive",
    "/en/executive/overdue-tasks",
    "/en/finance",
    "/en/finance/overdue-tasks",
    "/en/legal",
    "/en/legal/overdue-tasks",
    "/en/engineering",
    "/en/engineering/units/u1",
    "/en/cases/",
    "/cases",
  ])("refreshes %s", (path) => {
    expect(shouldLiveRefreshPath(path)).toBe(true);
  });

  it.each([
    "/en/notifications", // has its own live poll
    "/en/operations/requests", // has its own feed poll
    "/en/operations/archive-checks/a1",
    "/en/users",
    "/en/users/2fa-requests",
    "/en/users/2fa-reset/u1",
    "/en/imports",
    "/en/backups",
    "/en/audit-logs",
    "/en/system/monitoring",
    "/en/system/general-settings",
    "/en/executive/document-templates",
    "/en/executive/project-settings",
    "/en/login",
    "/en/tv",
    "/en/print/handover/u1",
    "/en/units/u1/extra",
    "",
  ])("leaves %s alone", (path) => {
    expect(shouldLiveRefreshPath(path)).toBe(false);
  });

  it("handles missing paths", () => {
    expect(shouldLiveRefreshPath(null)).toBe(false);
    expect(shouldLiveRefreshPath(undefined)).toBe(false);
  });
});

describe("shouldRunLiveRefresh", () => {
  const base = {
    trigger: "interval" as const,
    inFlightSince: null,
    visibilityState: "visible",
    online: true,
    lastRefreshAt: 0,
    now: 100_000,
    busy: false,
  };

  it("runs a normal interval tick", () => {
    expect(shouldRunLiveRefresh(base)).toBe(true);
  });

  it("skips while the tab is hidden", () => {
    expect(shouldRunLiveRefresh({ ...base, visibilityState: "hidden" })).toBe(false);
    expect(
      shouldRunLiveRefresh({ ...base, trigger: "visible", visibilityState: "hidden" })
    ).toBe(false);
  });

  it("skips while offline", () => {
    expect(shouldRunLiveRefresh({ ...base, online: false })).toBe(false);
  });

  it("never overlaps a running refresh", () => {
    expect(
      shouldRunLiveRefresh({ ...base, inFlightSince: base.now - 1_000 })
    ).toBe(false);
  });

  it("lets a stuck refresh expire", () => {
    expect(
      shouldRunLiveRefresh({
        ...base,
        inFlightSince: base.now - LIVE_REFRESH_MAX_IN_FLIGHT_MS - 1,
      })
    ).toBe(true);
  });

  it("skips while the user is busy", () => {
    expect(shouldRunLiveRefresh({ ...base, busy: true })).toBe(false);
    expect(shouldRunLiveRefresh({ ...base, trigger: "focus", busy: true })).toBe(false);
  });

  it("refreshes immediately on focus or visibility", () => {
    expect(shouldRunLiveRefresh({ ...base, trigger: "focus" })).toBe(true);
    expect(shouldRunLiveRefresh({ ...base, trigger: "visible" })).toBe(true);
  });

  it("ignores a focus burst right after a refresh", () => {
    const recent = base.now - (LIVE_REFRESH_MIN_GAP_MS - 1);
    expect(
      shouldRunLiveRefresh({ ...base, trigger: "focus", lastRefreshAt: recent })
    ).toBe(false);
    expect(
      shouldRunLiveRefresh({ ...base, trigger: "visible", lastRefreshAt: recent })
    ).toBe(false);
    // the timer is not subject to the burst guard
    expect(
      shouldRunLiveRefresh({ ...base, trigger: "interval", lastRefreshAt: recent })
    ).toBe(true);
  });
});

function el(partial: Partial<BusyElementLike> & { ignored?: boolean }): BusyElementLike {
  const { ignored, ...rest } = partial;
  return {
    isConnected: true,
    closest: (selector: string) =>
      ignored && selector.includes("data-live-refresh-ignore") ? {} : null,
    getAttribute: () => null,
    ...rest,
  };
}

describe("isTypingTarget", () => {
  it("is true for text fields, textareas, selects and editable regions", () => {
    expect(isTypingTarget(el({ tagName: "INPUT", type: "text" }))).toBe(true);
    expect(isTypingTarget(el({ tagName: "INPUT", type: "email" }))).toBe(true);
    expect(isTypingTarget(el({ tagName: "INPUT" }))).toBe(true);
    expect(isTypingTarget(el({ tagName: "TEXTAREA" }))).toBe(true);
    expect(isTypingTarget(el({ tagName: "SELECT" }))).toBe(true);
    expect(isTypingTarget(el({ tagName: "DIV", isContentEditable: true }))).toBe(true);
  });

  it("is false for buttons, checkboxes and plain elements", () => {
    expect(isTypingTarget(el({ tagName: "BUTTON" }))).toBe(false);
    expect(isTypingTarget(el({ tagName: "INPUT", type: "checkbox" }))).toBe(false);
    expect(isTypingTarget(el({ tagName: "INPUT", type: "submit" }))).toBe(false);
    expect(isTypingTarget(el({ tagName: "BODY" }))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("does not treat filter boxes as typing", () => {
    expect(isTypingTarget(el({ tagName: "INPUT", type: "search" }))).toBe(false);
    expect(isTypingTarget(el({ tagName: "INPUT", type: "text", ignored: true }))).toBe(
      false
    );
  });
});

describe("dirty tracker", () => {
  const form = {};
  const otherForm = {};

  it("marks changed fields and clears them when their form is submitted", () => {
    const tracker = createDirtyTracker();
    const field = el({ tagName: "TEXTAREA", form });
    const other = el({ tagName: "INPUT", type: "text", form: otherForm });
    tracker.markChanged(field, 1_000);
    tracker.markChanged(other, 1_000);
    expect(tracker.isDirty(2_000)).toBe(true);
    tracker.markSubmitted(form);
    expect(tracker.isDirty(2_000)).toBe(true); // other form still unsaved
    tracker.markSubmitted(otherForm);
    expect(tracker.isDirty(2_000)).toBe(false);
  });

  it("also protects unsaved fields that are not inside a form", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "TEXTAREA" }), 1_000);
    expect(tracker.isDirty(2_000)).toBe(true);
  });

  it("forgets fields that left the page", () => {
    const tracker = createDirtyTracker();
    const field = el({ tagName: "TEXTAREA", form });
    tracker.markChanged(field, 1_000);
    field.isConnected = false;
    expect(tracker.isDirty(2_000)).toBe(false);
  });

  it("expires after the TTL so one abandoned field cannot freeze a page forever", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "TEXTAREA", form }), 1_000);
    expect(tracker.isDirty(1_000 + LIVE_REFRESH_DIRTY_TTL_MS)).toBe(true);
    expect(tracker.isDirty(1_000 + LIVE_REFRESH_DIRTY_TTL_MS + 1)).toBe(false);
  });

  it("ignores search boxes, hidden inputs and opted-out filters", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "INPUT", type: "search", form }), 1_000);
    tracker.markChanged(el({ tagName: "INPUT", type: "hidden", form }), 1_000);
    tracker.markChanged(el({ tagName: "INPUT", type: "text", ignored: true }), 1_000);
    expect(tracker.isDirty(2_000)).toBe(false);
  });

  it("clear() drops everything", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "TEXTAREA", form }), 1_000);
    tracker.clear();
    expect(tracker.isDirty(1_001)).toBe(false);
  });
});

describe("isUserBusy", () => {
  function doc(
    activeElement: BusyElementLike | null,
    overlayOpen = false
  ): BusyDocumentLike {
    return { activeElement, querySelector: () => (overlayOpen ? {} : null) };
  }

  it("is idle on a calm page", () => {
    expect(isUserBusy(doc(el({ tagName: "BODY" })), createDirtyTracker(), 1)).toBe(false);
  });

  it("is busy while a field has focus", () => {
    expect(isUserBusy(doc(el({ tagName: "TEXTAREA" })), createDirtyTracker(), 1)).toBe(
      true
    );
  });

  it("is busy while a dialog, menu or select list is open", () => {
    expect(isUserBusy(doc(null, true), createDirtyTracker(), 1)).toBe(true);
  });

  it("is busy while there is unsaved input, even without focus", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "TEXTAREA", form: {} }), 1);
    expect(isUserBusy(doc(null), tracker, 2)).toBe(true);
  });

  it("looks for open overlays with the ARIA roles base-ui renders", () => {
    let seen = "";
    const d: BusyDocumentLike = {
      activeElement: null,
      querySelector: (selector) => {
        seen = selector;
        return null;
      },
    };
    isUserBusy(d, createDirtyTracker(), 1);
    expect(seen).toContain('[role="dialog"]');
    expect(seen).toContain('[role="alertdialog"]');
    expect(seen).toContain('[role="menu"]');
    expect(seen).toContain('[role="listbox"]');
    expect(seen).toContain("data-live-refresh-pause");
  });
});
