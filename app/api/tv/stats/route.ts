import { NextResponse } from "next/server";

import { patchDisplaySessionCookiesOnNextResponse } from "@/lib/auth/patch-display-session-next";
import { canAccessTvPage } from "@/lib/tv/tv-access";
import { readTvApiSession } from "@/lib/tv/tv-api-session";
import { getTvDisplayStats } from "@/lib/tv/tv-stats";
import { isInfrastructureError } from "@/lib/prisma/infrastructure-error";

export const dynamic = "force-dynamic";

async function respondTvStats(
  body: unknown,
  init?: ResponseInit
): Promise<NextResponse> {
  const response = NextResponse.json(body, init);
  return patchDisplaySessionCookiesOnNextResponse(
    response,
    process.env.AUTH_SECRET
  );
}

export async function GET() {
  const sessionResult = await readTvApiSession();
  if (sessionResult.kind === "unavailable") {
    return respondTvStats({ error: "Service unavailable" }, { status: 503 });
  }
  if (sessionResult.kind === "unauthorized") {
    return respondTvStats({ error: "Unauthorized" }, { status: 401 });
  }

  const session = sessionResult.session;
  if (!canAccessTvPage(session.user.role)) {
    return respondTvStats({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stats = await getTvDisplayStats();
    return respondTvStats(stats);
  } catch (error) {
    if (isInfrastructureError(error)) {
      return respondTvStats({ error: "Service unavailable" }, { status: 503 });
    }
    throw error;
  }
}