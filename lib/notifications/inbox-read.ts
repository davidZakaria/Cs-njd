import type { Role } from "@prisma/client";

import { pickBilingual } from "@/lib/notifications/bilingual";
import { attachCallLogDisplayToItems } from "@/lib/notifications/call-log-inbox-display";
import type { CallLogInboxDisplay } from "@/lib/notifications/call-log-inbox-display-types";
import { parseCallLogTicketId } from "@/lib/notifications/call-log-dedupe";
import { attachCallLogReplyToItems } from "@/lib/notifications/call-log-reply";
import type { CallLogReplyInfo } from "@/lib/notifications/call-log-reply-types";
import {
  INBOX_TAB_TO_ENUM,
  type InboxTabKey,
} from "@/lib/notifications/inbox-types";
import { basePrisma } from "@/lib/prisma";

/** Max inbox rows returned per tab (same cap the notifications page has always used). */
export const INBOX_TAB_TAKE = 60;

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  link: string | null;
  createdAt: string;
};

export type ActivityNotificationItem = NotificationItem & {
  callLogReply?: CallLogReplyInfo | null;
  callLogDisplay?: CallLogInboxDisplay | null;
  callLogTicketId?: string | null;
};

export type InboxUnreadCounts = {
  callLogs: number;
  requestsAndFiles: number;
  overdueTasks: number;
  total: number;
};

export type InboxSnapshot = {
  itemsByTab: {
    callLogs: ActivityNotificationItem[];
    requestsAndFiles: ActivityNotificationItem[];
  };
  unreadCounts: InboxUnreadCounts;
  /** Server time the snapshot was read (ISO). Lets the client ignore out-of-order responses. */
  fetchedAt: string;
};

export function mapNotificationRows(
  items: Array<{
    id: string;
    title: string;
    message: string;
    isRead: boolean;
    link: string | null;
    createdAt: Date;
  }>,
  locale: string
): NotificationItem[] {
  return items.map((item) => ({
    id: item.id,
    title: pickBilingual(item.title, locale),
    message: pickBilingual(item.message, locale),
    isRead: item.isRead,
    link: item.link,
    createdAt: item.createdAt.toISOString(),
  }));
}

export function inboxWhereForTab(userId: string, tab: InboxTabKey) {
  if (tab === "callLogs") {
    return {
      userId,
      kind: "ACTIVITY" as const,
      inboxTab: INBOX_TAB_TO_ENUM.callLogs,
    };
  }
  if (tab === "requestsAndFiles") {
    return {
      userId,
      OR: [
        {
          kind: "ACTIVITY" as const,
          inboxTab: INBOX_TAB_TO_ENUM.requestsAndFiles,
        },
        { kind: "GENERAL" as const, inboxTab: null },
      ],
    };
  }
  return {
    userId,
    kind: "ACTIVITY" as const,
    inboxTab: INBOX_TAB_TO_ENUM.overdueTasks,
  };
}

export async function readActivityNotificationsForUser(input: {
  userId: string;
  role: Role;
  tab: InboxTabKey;
  locale: string;
}): Promise<ActivityNotificationItem[]> {
  const { userId, role, tab, locale } = input;
  const rows = await basePrisma.notification.findMany({
    where: inboxWhereForTab(userId, tab),
    orderBy: { createdAt: "desc" },
    take: INBOX_TAB_TAKE,
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      link: true,
      createdAt: true,
      dedupeKey: true,
    },
  });

  const mapped = mapNotificationRows(rows, locale);
  if (tab !== "callLogs") {
    return mapped;
  }

  const inboxRows = rows.map((row) => ({ id: row.id, dedupeKey: row.dedupeKey }));
  const [replyById, displayById] = await Promise.all([
    attachCallLogReplyToItems(inboxRows, role),
    attachCallLogDisplayToItems(inboxRows),
  ]);

  return mapped.map((item, index) => ({
    ...item,
    callLogReply: replyById.get(item.id) ?? null,
    callLogDisplay: displayById.get(item.id) ?? null,
    callLogTicketId: parseCallLogTicketId(rows[index]?.dedupeKey),
  }));
}

export async function readInboxUnreadCountsForUser(
  userId: string
): Promise<InboxUnreadCounts> {
  const [callLogs, requestsAndFiles] = await Promise.all([
    basePrisma.notification.count({
      where: { ...inboxWhereForTab(userId, "callLogs"), isRead: false },
    }),
    basePrisma.notification.count({
      where: { ...inboxWhereForTab(userId, "requestsAndFiles"), isRead: false },
    }),
  ]);

  return {
    callLogs,
    requestsAndFiles,
    overdueTasks: 0,
    total: callLogs + requestsAndFiles,
  };
}

/**
 * One read of everything the Notifications page and the sidebar badge show:
 * both visible tabs' lists plus the per-tab unread counts. Used by the
 * server-rendered page, the server actions and GET /api/notifications/inbox so
 * every counter on screen comes from the same query.
 */
export async function readInboxSnapshotForUser(input: {
  userId: string;
  role: Role;
  locale: string;
}): Promise<InboxSnapshot> {
  const [callLogs, requestsAndFiles, unreadCounts] = await Promise.all([
    readActivityNotificationsForUser({ ...input, tab: "callLogs" }),
    readActivityNotificationsForUser({ ...input, tab: "requestsAndFiles" }),
    readInboxUnreadCountsForUser(input.userId),
  ]);

  return {
    itemsByTab: { callLogs, requestsAndFiles },
    unreadCounts,
    fetchedAt: new Date().toISOString(),
  };
}
