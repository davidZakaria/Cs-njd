import { beforeEach, describe, expect, it, vi } from "vitest";

const publishLiveChange = vi.fn();
const createMany = vi.fn(async (args: { data: unknown[] }) => ({ count: args.data.length }));
const create = vi.fn(async (args: { data: unknown }) => ({ id: "n1", ...(args.data as object) }));
const findMany = vi.fn(async () => [{ id: "user_a" }, { id: "user_b" }]);
const findFirst = vi.fn(async () => ({ id: "user_a" }));

vi.mock("@/lib/live/live-publish", () => ({ publishLiveChange: (...a: unknown[]) => publishLiveChange(...a) }));
vi.mock("@/lib/prisma", () => ({
  basePrisma: {
    user: { findMany: () => findMany(), findFirst: () => findFirst() },
    notification: {
      create: (args: { data: unknown }) => create(args),
      createMany: (args: { data: unknown[] }) => createMany(args),
    },
  },
}));

import { liveNotificationChanges } from "@/lib/live/live-events";
import { createNotification, createNotifications } from "@/lib/notifications/create-notification";
import { notifyRolesInboxTab, notifyUserInboxTab } from "@/lib/notifications/inbox-delivery";
import { notifyRoles, notifyUser } from "@/lib/services/notifications";

describe("notification writes publish per-recipient live changes", () => {
  beforeEach(() => {
    publishLiveChange.mockClear();
  });

  it("liveNotificationChanges dedupes and targets each recipient", () => {
    expect(liveNotificationChanges(["user_a", "user_a", "user_b"])).toEqual([
      { t: "notification", r: "user_a" },
      { t: "notification", r: "user_b" },
    ]);
  });

  it("createNotification / createNotifications", async () => {
    await createNotification({ userId: "user_a", title: "Fake", message: "Fake" });
    await createNotifications([
      { userId: "user_a", title: "Fake", message: "Fake" },
      { userId: "user_b", title: "Fake", message: "Fake" },
    ]);
    expect(publishLiveChange.mock.calls).toEqual([
      [[{ t: "notification", r: "user_a" }]],
      [[{ t: "notification", r: "user_a" }, { t: "notification", r: "user_b" }]],
    ]);
  });

  it("inbox delivery and services helpers", async () => {
    await notifyRolesInboxTab({
      roles: ["MANAGEMENT"],
      inboxTab: "CALL_LOG",
      titleEn: "Fake",
      titleAr: "Fake",
      messageEn: "Fake",
      messageAr: "Fake",
    });
    await notifyUserInboxTab({
      userId: "user_a",
      inboxTab: "CALL_LOG",
      titleEn: "Fake",
      titleAr: "Fake",
      messageEn: "Fake",
      messageAr: "Fake",
    });
    await notifyUser("user_a", "Fake", "Fake", "Fake", "Fake");
    await notifyRoles(["MANAGEMENT"], "Fake", "Fake", "Fake", "Fake");
    expect(publishLiveChange).toHaveBeenCalledTimes(4);
    for (const [changes] of publishLiveChange.mock.calls) {
      for (const change of changes as { t: string; r?: string }[]) {
        expect(change.t).toBe("notification");
        expect(change.r).toMatch(/^user_/);
      }
    }
  });
});
