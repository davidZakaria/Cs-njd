"use server";

import { auth } from "@/lib/auth";
import {
  inboxWhereForTab,
  mapNotificationRows,
  readActivityNotificationsForUser,
  readInboxUnreadCountsForUser,
  type NotificationItem,
  type ActivityNotificationItem,
  type InboxUnreadCounts,
} from "@/lib/notifications/inbox-read";
import {
  INBOX_TAB_TO_ENUM,
  type InboxTabKey,
} from "@/lib/notifications/inbox-types";
import { liveNotificationChanges } from "@/lib/live/live-events";
import { publishLiveChange } from "@/lib/live/live-publish";
import { basePrisma } from "@/lib/prisma";
import type { Role } from "@prisma/client";
import { getLocale } from "next-intl/server";
import { actionFail, actionOk, type ActionResult } from "@/lib/actions/result";

export type {
  NotificationItem,
  ActivityNotificationItem,
  InboxUnreadCounts,
};

export async function getMyNotifications(): Promise<
  ActionResult & { items?: NotificationItem[] }
> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  const locale = await getLocale();

  const items = await basePrisma.notification.findMany({
    where: { userId: session.user.id, kind: "GENERAL" },
    orderBy: { createdAt: "desc" },
    take: 40,
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      link: true,
      createdAt: true,
    },
  });

  return { success: true, items: mapNotificationRows(items, locale) };
}

export async function getMyUnreadNotificationCount(): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;

  return basePrisma.notification.count({
    where: { userId: session.user.id, isRead: false, kind: "GENERAL" },
  });
}

export async function getMyActivityNotifications(
  tab: InboxTabKey = "callLogs"
): Promise<ActionResult & { items?: ActivityNotificationItem[] }> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  const locale = await getLocale();
  const items = await readActivityNotificationsForUser({
    userId: session.user.id,
    role: session.user.role as Role,
    tab,
    locale,
  });

  return { success: true, items };
}

export async function getMyUnreadActivityNotificationCount(
  tab?: InboxTabKey
): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;

  if (tab) {
    return basePrisma.notification.count({
      where: { ...inboxWhereForTab(session.user.id, tab), isRead: false },
    });
  }

  const counts = await getMyInboxUnreadCounts();
  return counts.total;
}

export async function getMyInboxUnreadCounts(): Promise<InboxUnreadCounts> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      callLogs: 0,
      requestsAndFiles: 0,
      overdueTasks: 0,
      total: 0,
    };
  }

  return readInboxUnreadCountsForUser(session.user.id);
}

function markReadWhereForTab(userId: string, tab?: InboxTabKey) {
  if (!tab) {
    return {
      userId,
      isRead: false,
      OR: [
        { kind: "ACTIVITY" as const, inboxTab: INBOX_TAB_TO_ENUM.callLogs },
        { kind: "ACTIVITY" as const, inboxTab: INBOX_TAB_TO_ENUM.requestsAndFiles },
        { kind: "GENERAL" as const, inboxTab: null },
      ],
    };
  }
  return { ...inboxWhereForTab(userId, tab), isRead: false };
}

export async function markActivityNotificationAsRead(
  id: string
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  const notification = await basePrisma.notification.findFirst({
    where: {
      id,
      userId: session.user.id,
      OR: [
        { kind: "ACTIVITY" },
        { kind: "GENERAL", inboxTab: null },
      ],
    },
    select: { id: true, isRead: true, readAt: true },
  });

  if (!notification) return actionFail("Notification not found");

  const now = new Date();
  if (!notification.isRead) {
    await basePrisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: now },
    });
  } else if (!notification.readAt) {
    await basePrisma.notification.update({
      where: { id },
      data: { readAt: now },
    });
  }

  publishLiveChange(liveNotificationChanges([session.user.id]));
  // No revalidatePath: the inbox updates its own list and badges (inbox live coordinator),
  // so the action response no longer carries a full re-render of the page.
  return actionOk();
}

export async function markAllActivityNotificationsAsRead(
  tab?: InboxTabKey
): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  const now = new Date();
  await basePrisma.notification.updateMany({
    where: markReadWhereForTab(session.user.id, tab),
    data: { isRead: true, readAt: now },
  });

  publishLiveChange(liveNotificationChanges([session.user.id]));
  // No revalidatePath: the inbox marks the tab read in place and the coordinator's single
  // follow-up poll confirms it; other tabs hear the live change.
  return actionOk();
}

export async function markNotificationAsRead(id: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  const notification = await basePrisma.notification.findFirst({
    where: { id, userId: session.user.id, kind: "GENERAL" },
  });

  if (!notification) return actionFail("Notification not found");

  if (!notification.isRead) {
    await basePrisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
    publishLiveChange(liveNotificationChanges([session.user.id]));
  }

  return actionOk();
}

export async function markAllNotificationsAsRead(): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return actionFail("Unauthorized");

  await basePrisma.notification.updateMany({
    where: { userId: session.user.id, isRead: false, kind: "GENERAL" },
    data: { isRead: true },
  });

  publishLiveChange(liveNotificationChanges([session.user.id]));
  // No revalidatePath("/", "layout"): that re-rendered whatever page the user was on. The
  // bell re-reads its own list; other tabs hear the live change.
  return actionOk();
}
