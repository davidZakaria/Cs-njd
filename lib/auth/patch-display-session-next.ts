import { NextResponse } from "next/server";
import { cookies } from "next/headers";

import { displaySessionCookieAttributes } from "@/lib/auth/display-session";
import {
  patchDisplaySessionCookiesOnResponse,
  sessionCookieRoleFromRequestCookies,
} from "@/lib/auth/patch-display-session-cookie";

export async function patchDisplaySessionCookiesOnNextResponse(
  response: NextResponse,
  secret: string | undefined
): Promise<NextResponse> {
  const patched = await patchDisplaySessionCookiesOnResponse(
    new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    }),
    secret
  );

  return new NextResponse(patched.body, {
    status: patched.status,
    statusText: patched.statusText,
    headers: patched.headers,
  });
}

/** Re-write Auth.js session cookies in the Next.js cookie store (route handlers / RSC). */
export async function patchDisplaySessionCookiesInStore(
  secret: string | undefined
): Promise<void> {
  if (!secret) return;

  const store = await cookies();
  const role = await sessionCookieRoleFromRequestCookies(
    store.getAll().map((entry) => ({ name: entry.name, value: entry.value })),
    secret
  );
  if (role !== "DISPLAY") return;

  const attrs = displaySessionCookieAttributes();
  for (const entry of store.getAll()) {
    if (!entry.name.includes("authjs.session-token")) continue;
    store.set(entry.name, entry.value, attrs);
  }
}