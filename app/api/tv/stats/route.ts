import { NextResponse } from "next/server";

import { canAccessTvPage } from "@/lib/tv/tv-access";
import { readTvApiSession } from "@/lib/tv/tv-api-session";
import { getTvDisplayStats } from "@/lib/tv/tv-stats";
import { isInfrastructureError } from "@/lib/prisma/infrastructure-error";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessionResult = await readTvApiSession();
  if (sessionResult.kind === "unavailable") {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }
  if (sessionResult.kind === "unauthorized") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session = sessionResult.session;
  if (!canAccessTvPage(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stats = await getTvDisplayStats();
    return NextResponse.json(stats);
  } catch (error) {
    if (isInfrastructureError(error)) {
      return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
    }
    throw error;
  }
}