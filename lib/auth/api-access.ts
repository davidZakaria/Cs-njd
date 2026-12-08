import type { Role } from "@prisma/client";
import { NextResponse } from "next/server";

import { isDisplayRole } from "@/lib/auth/display-session";
import { displayRoleMayAccessApi } from "@/lib/tv/tv-access";

import {
  isAuthApiPath,
  isMaintenanceApiPath,
} from "@/lib/auth/api-protected-session";

export function isPublicApiPath(pathname: string): boolean {
  return isMaintenanceApiPath(pathname);
}

export { isAuthApiPath, isMaintenanceApiPath };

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