import type { Role } from "@prisma/client";
import { NextResponse } from "next/server";

import { isDisplayRole } from "@/lib/auth/display-session";
import { displayRoleMayAccessApi } from "@/lib/tv/tv-access";

const PUBLIC_API_PREFIXES = ["/api/auth", "/api/system/maintenance"] as const;

export function isPublicApiPath(pathname: string): boolean {
  return PUBLIC_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function roleMayAccessApi(role: Role, pathname: string): boolean {
  if (isPublicApiPath(pathname)) return true;
  if (isDisplayRole(role)) {
    return displayRoleMayAccessApi(pathname);
  }
  return true;
}

export function apiAccessDeniedResponse(): NextResponse {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export function apiUnauthorizedResponse(): NextResponse {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}