import { NextResponse, type NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import {
  readInboxSnapshotForUser,
  readInboxUnreadCountsForUser,
} from "@/lib/notifications/inbox-read";
import { canAccessRoute } from "@/lib/rbac";
import type { Role } from "@prisma/client";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
} as const;

function resolveLocale(req: NextRequest): string {
  const requested = req.nextUrl.searchParams.get("locale");
  return requested === "ar" ? "ar" : "en";
}

/**
 * Live snapshot for the Notifications inbox (Call logs + Requests & files lists
 * and the per-tab unread counts) and the sidebar notifications badge.
 *
 * Plain GET with cache: "no-store" on the client, same pattern as /api/tv/stats.
 * Unlike a polled server action it does not go through the router's serialized
 * action queue, and failures come back as HTTP status codes the client can
 * ignore without wiping the list.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  if (!canAccessRoute(session.user.role, "/notifications")) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const locale = resolveLocale(req);
  const scope = req.nextUrl.searchParams.get("scope");

  if (scope === "counts") {
    const unreadCounts = await readInboxUnreadCountsForUser(session.user.id);
    return NextResponse.json(
      { unreadCounts, fetchedAt: new Date().toISOString() },
      { headers: NO_STORE_HEADERS }
    );
  }

  const snapshot = await readInboxSnapshotForUser({
    userId: session.user.id,
    role: session.user.role as Role,
    locale,
  });

  return NextResponse.json(snapshot, { headers: NO_STORE_HEADERS });
}
