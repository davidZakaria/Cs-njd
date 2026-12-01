import type { NotificationInboxTab } from "@prisma/client";

export type InboxTabKey = "callLogs" | "requestsAndFiles" | "overdueTasks";

/** Tabs shown in the notifications inbox UI (overdue digests disabled by default). */
export const VISIBLE_ACTIVITY_INBOX_TABS: InboxTabKey[] = [
  "callLogs",
  "requestsAndFiles",
];

export const INBOX_TAB_TO_ENUM: Record<InboxTabKey, NotificationInboxTab> = {
  callLogs: "CALL_LOG",
  requestsAndFiles: "REQUESTS_AND_FILES",
  overdueTasks: "OVERDUE_TASKS",
};

export function inboxTabFromParam(param: string | undefined): InboxTabKey {
  if (param === "requests" || param === "requestsAndFiles") {
    return "requestsAndFiles";
  }
  if (param === "overdue" || param === "overdueTasks") {
    return "callLogs";
  }
  return "callLogs";
}

export function inboxTabQueryParam(tab: InboxTabKey): string {
  if (tab === "requestsAndFiles") return "requests";
  if (tab === "overdueTasks") return "overdue";
  return "calls";
}
