import type { NextRequest } from "next/server";

import { getLiveHub } from "@/lib/live/live-hub.server";
import { liveUpdatesDisabled } from "@/lib/live/live-publish";
import { createLiveStreamResponse } from "@/lib/live/live-stream.server";
import { canAccessTvPage } from "@/lib/tv/tv-access";
import { readTvApiSession } from "@/lib/tv/tv-api-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" } as const;

/**
 * Real-time nudge for the TV wall: only "tickets changed" / "requests changed", no ids and
 * no data. The TV then re-reads /api/tv/stats as before.
 */
export async function GET(req: NextRequest) {
  if (liveUpdatesDisabled()) {
    return new Response(null, { status: 204, headers: NO_STORE });
  }
  const sessionResult = await readTvApiSession();
  if (sessionResult.kind === "unavailable") {
    return new Response(null, { status: 503, headers: NO_STORE });
  }
  if (sessionResult.kind === "unauthorized") {
    return new Response(null, { status: 401, headers: NO_STORE });
  }
  if (!canAccessTvPage(sessionResult.session.user.role)) {
    return new Response(null, { status: 403, headers: NO_STORE });
  }

  return createLiveStreamResponse({
    hub: getLiveHub(),
    viewer: { kind: "tv" },
    signal: req.signal,
  });
}
