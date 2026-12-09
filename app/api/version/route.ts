import { APP_VERSION } from "@/lib/app-version/app-version";

export const dynamic = "force-dynamic";

/**
 * Which build this server runs. Cheap on purpose: no session read, no database — the
 * middleware has already required a signed-in session for /api/*.
 */
export function GET() {
  return Response.json(
    { v: APP_VERSION },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
