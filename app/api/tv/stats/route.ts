import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { canAccessTvPage } from "@/lib/tv/tv-access";
import { getTvDisplayStats } from "@/lib/tv/tv-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user || session.error) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!canAccessTvPage(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const stats = await getTvDisplayStats();
  return NextResponse.json(stats);
}