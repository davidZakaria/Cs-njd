import { describe, expect, it } from "vitest";

import {
  createDirtyTracker,
  isOpenOverlayElement,
  isTypingTarget,
  isUserBusy,
  LIVE_REFRESH_DIRTY_TTL_MS,
  LIVE_REFRESH_INTERVAL_MS,
  LIVE_REFRESH_MAX_IN_FLIGHT_MS,
  LIVE_REFRESH_MIN_GAP_MS,
  OPEN_OVERLAY_CANDIDATE_SELECTOR,
  shouldLiveRefreshPath,
  shouldRunLiveRefresh,
  type BusyDocumentLike,
  type BusyElementLike,
  type BusyLatchState,
  type BusyOverlayLike,
} from "@/lib/live-refresh/live-refresh";
import {
  isUserIdlePaused,
  LIVE_REFRESH_IDLE_CUTOFF_MS,
  resetUserIdleForTests,
  touchUserActivity,
} from "@/lib/live-refresh/user-idle";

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

  it("skips background refresh after the idle cutoff until the user is active again", () => {
    const start = 500_000;
    resetUserIdleForTests(start);
    const pausedAt = start + LIVE_REFRESH_IDLE_CUTOFF_MS + 1;
    expect(isUserIdlePaused(pausedAt)).toBe(true);
    expect(
      shouldRunLiveRefresh({
        ...base,
        now: pausedAt,
        idlePaused: isUserIdlePaused(pausedAt),
      })
    ).toBe(false);

    touchUserActivity(pausedAt + 1);
    expect(isUserIdlePaused(pausedAt + 2)).toBe(false);
    expect(
      shouldRunLiveRefresh({
        ...base,
        now: pausedAt + 2,
        idlePaused: isUserIdlePaused(pausedAt + 2),
      })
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

  it("does not re-baseline a field on refocus while it is still dirty", () => {
    const tracker = createDirtyTracker();
    const field = el({ tagName: "TEXTAREA", form, value: "hello" });
    tracker.rememberInitial(field);
    field.value = "hello!";
    tracker.markChanged(field, 1_000);
    tracker.rememberInitial(field);
    expect(tracker.isDirty(2_000)).toBe(true);
  });

  it("clears dirty state when the value returns to its initial value", () => {
    const tracker = createDirtyTracker();
    const field = el({ tagName: "TEXTAREA", form, value: "hello" });
    tracker.rememberInitial(field);
    field.value = "hello!";
    tracker.markChanged(field, 1_000);
    expect(tracker.isDirty(2_000)).toBe(true);
    field.value = "hello";
    expect(tracker.isDirty(2_001)).toBe(false);
  });
});

function overlay(partial: Partial<BusyOverlayLike>): BusyOverlayLike {
  return {
    offsetWidth: 120,
    offsetHeight: 40,
    getAttribute: (name) => {
      if (name === "role" && partial.getAttribute) {
        return partial.getAttribute(name);
      }
      return partial.getAttribute?.(name) ?? null;
    },
    hasAttribute: (name) => partial.hasAttribute?.(name) ?? false,
    ...partial,
  };
}

function docWithOverlays(
  activeElement: BusyElementLike | null,
  overlays: BusyOverlayLike[]
): BusyDocumentLike {
  return {
    activeElement,
    querySelector: (selector) => {
      if (selector.includes("aria-expanded")) return null;
      return null;
    },
    querySelectorAll: (selector) => {
      if (selector === OPEN_OVERLAY_CANDIDATE_SELECTOR) return overlays;
      return [];
    },
  };
}

describe("open overlay detection", () => {
  const emptyDoc: BusyDocumentLike = {
    activeElement: null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };

  it("ignores a stale listbox left in the DOM without an open signal", () => {
    const stale = overlay({
      getAttribute: (name) => (name === "role" ? "listbox" : null),
    });
    expect(isOpenOverlayElement(emptyDoc, stale)).toBe(false);
    expect(isUserBusy(docWithOverlays(null, [stale]), createDirtyTracker(), 1)).toBe(
      false
    );
  });

  it("treats a visible listbox with data-state=open as blocking", () => {
    const open = overlay({
      getAttribute: (name) => {
        if (name === "role") return "listbox";
        if (name === "data-state") return "open";
        return null;
      },
    });
    expect(isOpenOverlayElement(emptyDoc, open)).toBe(true);
    expect(isUserBusy(docWithOverlays(null, [open]), createDirtyTracker(), 1)).toBe(true);
  });

  it("stops treating an overlay as blocking after the busy TTL when nothing is dirty", () => {
    const open = overlay({
      getAttribute: (name) => {
        if (name === "role") return "dialog";
        if (name === "data-state") return "open";
        return null;
      },
    });
    const latch: BusyLatchState = { overlaySince: 1_000 };
    const now = 1_000 + LIVE_REFRESH_DIRTY_TTL_MS + 1;
    expect(
      isUserBusy(docWithOverlays(null, [open]), createDirtyTracker(), now, latch)
    ).toBe(false);
  });

  it("keeps blocking past the dirty TTL while a dialog is open and the field is still edited", () => {
    const open = overlay({
      getAttribute: (name) => {
        if (name === "role") return "dialog";
        if (name === "data-state") return "open";
        return null;
      },
    });
    const latch: BusyLatchState = { overlaySince: 1_000 };
    const now = 1_000 + LIVE_REFRESH_DIRTY_TTL_MS + 5_000;
    const tracker = createDirtyTracker();
    const field = el({ tagName: "TEXTAREA", form: {}, value: "hello" });
    tracker.rememberInitial(field);
    field.value = "hello!";
    tracker.markChanged(field, 1_000);
    expect(tracker.isSubstantivelyDirty(now)).toBe(true);
    expect(
      isUserBusy(docWithOverlays(null, [open]), tracker, now, latch)
    ).toBe(true);
    expect(tracker.isDirty(now)).toBe(false);
  });
});

describe("isUserBusy", () => {
  function doc(activeElement: BusyElementLike | null): BusyDocumentLike {
    return docWithOverlays(activeElement, []);
  }

  it("is idle on a calm page", () => {
    expect(isUserBusy(doc(el({ tagName: "BODY" })), createDirtyTracker(), 1)).toBe(false);
  });

  it("is busy while a field has focus", () => {
    expect(isUserBusy(doc(el({ tagName: "TEXTAREA" })), createDirtyTracker(), 1)).toBe(
      true
    );
  });

  it("is busy while there is unsaved input, even without focus", () => {
    const tracker = createDirtyTracker();
    tracker.markChanged(el({ tagName: "TEXTAREA", form: {} }), 1);
    expect(isUserBusy(doc(null), tracker, 2)).toBe(true);
  });
});
