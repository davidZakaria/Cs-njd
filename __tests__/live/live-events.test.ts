import { describe, expect, it } from "vitest";

import {
  decodeLiveNotifyPayload,
  encodeLiveNotifyPayload,
  filterLiveChangesForViewer,
  formatSseMessage,
  LIVE_MAX_CHANGES_PER_NOTIFY,
  LIVE_MAX_RECIPIENTS_PER_NOTIFY,
  liveChangesForMutation,
  liveTopicForModel,
  type LiveNotifyPayload,
} from "@/lib/live/live-events";

describe("liveTopicForModel", () => {
  it("maps watched models to topics", () => {
    expect(liveTopicForModel("Ticket")).toBe("ticket");
    expect(liveTopicForModel("UnitClient")).toBe("unit");
    expect(liveTopicForModel("ClientPhone")).toBe("client");
    expect(liveTopicForModel("RequestComment")).toBe("request");
    expect(liveTopicForModel("Notification")).toBe("notification");
  });

  it.each(["User", "AuditLog", "LoginHistory", "BackupLog", "SystemSetting", "TwoFactorResetRequest"])(
    "never publishes %s",
    (model) => {
      expect(liveTopicForModel(model)).toBeNull();
    }
  );
});

describe("liveChangesForMutation", () => {
  it("takes the unit id from a ticket result and copies no other field", () => {
    const changes = liveChangesForMutation({
      model: "Ticket",
      operation: "create",
      args: { data: { unitId: "unit_1", description: "Fake caller note 0100 000 0000" } },
      result: { id: "t1", unitId: "unit_1", description: "Fake caller note 0100 000 0000" },
    });
    expect(changes).toEqual([{ t: "ticket", u: "unit_1" }]);
    expect(JSON.stringify(changes)).not.toContain("Fake");
  });

  it("uses the unit's own id and project for Unit writes", () => {
    expect(
      liveChangesForMutation({
        model: "Unit",
        operation: "update",
        args: { where: { id: "unit_2" }, data: {} },
        result: { id: "unit_2", projectId: "proj_1", code: "FAKE-1" },
      })
    ).toEqual([{ t: "unit", u: "unit_2", p: "proj_1" }]);
  });

  it("ignores reads", () => {
    expect(
      liveChangesForMutation({ model: "Ticket", operation: "findMany", args: {}, result: [] })
    ).toEqual([]);
  });

  it("falls back to args for bulk writes that only return a count", () => {
    expect(
      liveChangesForMutation({
        model: "Ticket",
        operation: "updateMany",
        args: { where: { unitId: "unit_3" }, data: { status: "CLOSED" } },
        result: { count: 4 },
      })
    ).toEqual([{ t: "ticket", u: "unit_3" }]);
  });

  it("targets notifications at their recipient only", () => {
    expect(
      liveChangesForMutation({
        model: "Notification",
        operation: "createMany",
        args: { data: [{ userId: "user_a" }, { userId: "user_b" }] },
        result: { count: 2 },
      })
    ).toEqual([
      { t: "notification", r: "user_a" },
      { t: "notification", r: "user_b" },
    ]);
  });

  it("drops a per-user change whose recipient is unknown instead of broadcasting it", () => {
    expect(
      liveChangesForMutation({
        model: "Notification",
        operation: "updateMany",
        args: { where: { id: { in: ["n1"] } }, data: { readAt: new Date() } },
        result: { count: 1 },
      })
    ).toEqual([]);
  });

  it("rejects id values that are not plain ids", () => {
    expect(
      liveChangesForMutation({
        model: "Ticket",
        operation: "update",
        args: {},
        result: { unitId: { in: ["x"] } },
      })
    ).toEqual([{ t: "ticket" }]);
  });
});

describe("encode / decode", () => {
  it("round-trips and dedupes", () => {
    const raw = encodeLiveNotifyPayload([
      { t: "ticket", u: "u1" },
      { t: "ticket", u: "u1" },
      { t: "notification", r: "user_a" },
    ]);
    expect(decodeLiveNotifyPayload(raw)).toEqual({
      v: 1,
      e: [
        { t: "ticket", u: "u1" },
        { t: "notification", r: "user_a" },
      ],
    });
  });

  it("collapses a large burst to one id-less change per topic and stays small", () => {
    const many = Array.from({ length: LIVE_MAX_CHANGES_PER_NOTIFY + 10 }, (_, i) => ({
      t: "unit" as const,
      u: `unit_${i}`,
      p: "proj_1",
    }));
    const raw = encodeLiveNotifyPayload([...many, { t: "ticket", u: "x" }]);
    expect(decodeLiveNotifyPayload(raw)).toEqual({ v: 1, e: [{ t: "unit" }, { t: "ticket" }] });
    expect(raw.length).toBeLessThan(8000);
  });

  it("keeps the recipient of per-user changes when a burst is collapsed", () => {
    const many = Array.from({ length: LIVE_MAX_CHANGES_PER_NOTIFY + 5 }, (_, i) => ({
      t: "ticket" as const,
      u: `unit_${i}`,
    }));
    const raw = encodeLiveNotifyPayload([
      ...many,
      { t: "notification", r: "user_a" },
      { t: "request", r: "user_b" },
    ]);
    const decoded = decodeLiveNotifyPayload(raw)!;
    expect(decoded.e).toEqual([
      { t: "ticket" },
      { t: "notification", r: "user_a" },
      { t: "request", r: "user_b" },
    ]);
    expect(
      filterLiveChangesForViewer(decoded, { kind: "staff", userId: "user_c", projectScope: null })
    ).toEqual({ e: [{ t: "ticket" }] });
    expect(raw.length).toBeLessThan(8000);
  });

  it("drops (never broadcasts) per-user changes above the recipient cap", () => {
    const users = Array.from({ length: LIVE_MAX_RECIPIENTS_PER_NOTIFY + 1 }, (_, i) => ({
      t: "notification" as const,
      r: `user_${i}`,
    }));
    const raw = encodeLiveNotifyPayload(users);
    expect(decodeLiveNotifyPayload(raw)).toEqual({ v: 1, e: [] });
  });

  it("decodes a collapsed burst with the maximum number of recipients", () => {
    const users = Array.from({ length: LIVE_MAX_RECIPIENTS_PER_NOTIFY }, (_, i) => ({
      t: "notification" as const,
      r: `user_${String(i).padStart(24, "x")}`,
    }));
    const raw = encodeLiveNotifyPayload(users);
    expect(raw.length).toBeLessThan(8000);
    expect(decodeLiveNotifyPayload(raw)!.e).toHaveLength(LIVE_MAX_RECIPIENTS_PER_NOTIFY);
  });

  it("ignores malformed or foreign payloads", () => {
    expect(decodeLiveNotifyPayload("not json")).toBeNull();
    expect(decodeLiveNotifyPayload(JSON.stringify({ v: 2, e: [] }))).toBeNull();
    expect(
      decodeLiveNotifyPayload(JSON.stringify({ v: 1, e: [{ t: "secrets" }, { t: "ticket", u: "a b" }] }))
    ).toEqual({ v: 1, e: [{ t: "ticket" }] });
  });
});

describe("filterLiveChangesForViewer", () => {
  const payload: LiveNotifyPayload = {
    v: 1,
    e: [
      { t: "ticket", u: "unit_j", p: "proj_jamila" },
      { t: "ticket", u: "unit_o", p: "proj_other" },
      { t: "client" },
      { t: "notification", r: "user_a" },
      { t: "notification", r: "user_b" },
      { t: "unit", u: "unit_unknown" },
    ],
  };

  it("sends per-user rows only to their recipient", () => {
    const msg = filterLiveChangesForViewer(payload, {
      kind: "staff",
      userId: "user_a",
      projectScope: null,
    });
    expect(msg?.e).toEqual([
      { t: "ticket", u: "unit_j" },
      { t: "ticket", u: "unit_o" },
      { t: "client" },
      { t: "notification" },
      { t: "unit", u: "unit_unknown" },
    ]);
    expect(JSON.stringify(msg)).not.toContain("user_");
    expect(JSON.stringify(msg)).not.toContain("proj_");
  });

  it("keeps community management inside its projects", () => {
    const msg = filterLiveChangesForViewer(payload, {
      kind: "staff",
      userId: "user_c",
      projectScope: new Set(["proj_jamila"]),
    });
    expect(msg?.e).toEqual([
      { t: "ticket", u: "unit_j" },
      { t: "client" },
      { t: "unit" }, // project unknown: topic only, no unit id
    ]);
    expect(JSON.stringify(msg)).not.toContain("unit_o");
  });

  it("gives the TV only ticket/request topics with no ids", () => {
    const msg = filterLiveChangesForViewer(
      { v: 1, e: [...payload.e, { t: "request", u: "unit_r" }] },
      { kind: "tv" }
    );
    expect(msg?.e).toEqual([{ t: "ticket" }, { t: "request" }]);
  });

  it("returns null when nothing is relevant", () => {
    expect(
      filterLiveChangesForViewer(
        { v: 1, e: [{ t: "notification", r: "someone_else" }] },
        { kind: "staff", userId: "user_a", projectScope: null }
      )
    ).toBeNull();
  });
});

describe("formatSseMessage", () => {
  it("writes one SSE frame", () => {
    expect(formatSseMessage("change", { e: [{ t: "ticket" }] })).toBe(
      'event: change\ndata: {"e":[{"t":"ticket"}]}\n\n'
    );
  });
});
