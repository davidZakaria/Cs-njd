import type { Role } from "@prisma/client";

import { actionFail, type ActionResult } from "@/lib/actions/result";
import {
  canAccessUnitAsCsAgent,
  resolveCsAgentScope,
  type SessionUserForScope,
} from "@/lib/auth/cs-agent-scope";
import { canManageUnitTickets } from "@/lib/auth/unit-ticket-access";
import { isCommunityManagedProject } from "@/lib/auth/community-project-scope";
import {
  isCommunityManagementRole,
  isCsAgentRole,
} from "@/lib/auth/unit-roles";

export async function assertCsAgentCanMutateTicket(
  user: SessionUserForScope,
  ticket: { agentId: string | null; unit: { agentId: string | null } }
): Promise<ActionResult | null> {
  if (canManageUnitTickets(user)) {
    return null;
  }

  if (isCommunityManagementRole(user.role)) {
    return actionFail("Unauthorized");
  }

  if (isCsAgentRole(user.role)) {
    return null;
  }

  return actionFail("Unauthorized");
}

export async function assertCsAgentUnitAccess(
  user: SessionUserForScope,
  unitAgentId: string | null | undefined
): Promise<ActionResult | null> {
  if (user.role !== "CS_AGENT") {
    return null;
  }

  const scope = await resolveCsAgentScope(user);
  if (!canAccessUnitAsCsAgent(scope, unitAgentId)) {
    return actionFail("Unauthorized");
  }

  return null;
}

export function isPrivilegedRole(role: Role): boolean {
  return role === "SUPER_ADMIN" || role === "MANAGEMENT";
}

export async function assertCommunityUnitAccess(
  user: SessionUserForScope,
  unit: { project: { id: string; name: string } }
): Promise<ActionResult | null> {
  if (!isCommunityManagementRole(user.role)) {
    return null;
  }

  if (!isCommunityManagedProject(unit.project)) {
    return actionFail("Forbidden");
  }

  return null;
}
