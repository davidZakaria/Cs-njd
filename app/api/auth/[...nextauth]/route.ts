import type { NextRequest } from "next/server";

import { handlers } from "@/lib/auth";
import { patchDisplaySessionCookiesOnResponse } from "@/lib/auth/patch-display-session-cookie";

async function withDisplaySessionCookie(
  handler: (req: NextRequest) => Promise<Response>,
  req: NextRequest
) {
  const response = await handler(req);
  return patchDisplaySessionCookiesOnResponse(
    response,
    process.env.AUTH_SECRET
  );
}

export async function GET(req: NextRequest) {
  return withDisplaySessionCookie(handlers.GET, req);
}

export async function POST(req: NextRequest) {
  return withDisplaySessionCookie(handlers.POST, req);
}