import type { Session } from "next-auth";

import { auth } from "@/lib/auth";
import { SESSION_REVOKED_ERROR } from "@/lib/auth/session-constants";
import { isInfrastructureError } from "@/lib/prisma/infrastructure-error";

export type TvApiSessionResult =
  | { kind: "ok"; session: Session }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

export async function readTvApiSession(): Promise<TvApiSessionResult> {
  try {
    const session = await auth();
    if (!session?.user || session.error === SESSION_REVOKED_ERROR) {
      return { kind: "unauthorized" };
    }
    return { kind: "ok", session };
  } catch (error) {
    if (isInfrastructureError(error)) {
      return { kind: "unavailable" };
    }
    throw error;
  }
}