import type { NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import { loadCommunityManagedProjectIds } from "@/lib/auth/community-project-scope";
import { isDisplayRole } from "@/lib/auth/display-session";
import { SESSION_REVOKED_ERROR } from "@/lib/auth/session-constants";
import { isCommunityManagementRole } from "@/lib/auth/unit-roles";
import { getLiveHub } from "@/lib/live/live-hub.server";
import { getLiveSessionWatch } from "@/lib/live/live-session-watch.server";
import { liveUpdatesDisabled } from "@/lib/live/live-publish";
import { createLiveStreamResponse } from "@/lib/live/live-stream.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" } as const;

/**
 * Real-time "something changed" stream for staff screens (Server-Sent Events).
 *
 * Events carry no record data — only a topic and an opaque unit id — and each viewer only
 * gets what its role and scope may see. Browsers then re-read through the existing pages
 * and APIs, which apply the normal permission checks. Middleware has already required a
 * complete (2FA-verified, active) session for /api/*.
 */
export async function GET(req: NextRequest) {
  if (liveUpdatesDisabled()) {
    // Kill switch: no stream. Screens keep their normal 15s polling; the client retries
    // with backoff (at most every 30s), which costs one empty response.
    return new Response(null, { status: 204, headers: NO_STORE });
  }
  const session = await auth();
  if (!session?.user?.id || session.error === SESSION_REVOKED_ERROR) {
    return new Response(null, { status: 401, headers: NO_STORE });
  }
  const role = session.user.role;
  if (isDisplayRole(role)) {
    // The TV uses /api/tv/live, which only carries what the TV shows.
    return new Response(null, { status: 403, headers: NO_STORE });
  }

  const projectScope = isCommunityManagementRole(role)
    ? new Set(await loadCommunityManagedProjectIds())
    : null;

  return createLiveStreamResponse({
    hub: getLiveHub(),
    viewer: { kind: "staff", userId: session.user.id, projectScope },
    signal: req.signal,
    sessionWatch: {
      watch: getLiveSessionWatch(),
      snapshot: {
        userId: session.user.id,
        role,
        sessionVersion:
          typeof session.user.sessionVersion === "number" ? session.user.sessionVersion : null,
      },
    },
  });
}
