import type { Role } from "@prisma/client";

import { isDisplayRole } from "@/lib/auth/display-session";

export function isDisplayRoleDenied(role: Role): boolean {
  return isDisplayRole(role);
}