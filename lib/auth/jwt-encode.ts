import { encode as defaultJwtEncode, type JWT } from "@auth/core/jwt";
import type { Role } from "@prisma/client";

import { DISPLAY_SESSION_MAX_AGE_SECONDS } from "@/lib/auth/display-session";
import { SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session-constants";

type EncodeParams = Parameters<typeof defaultJwtEncode>[0];

/** Auth.js encode overwrites `exp` from `maxAge` — DISPLAY kiosk sessions need a longer maxAge here. */
export async function encodeAuthSessionJwt(params: EncodeParams) {
  const token = params.token as JWT | undefined;
  const role = token?.role as Role | undefined;
  const maxAge =
    role === "DISPLAY"
      ? DISPLAY_SESSION_MAX_AGE_SECONDS
      : (params.maxAge ?? SESSION_MAX_AGE_SECONDS);
  return defaultJwtEncode({ ...params, maxAge });
}