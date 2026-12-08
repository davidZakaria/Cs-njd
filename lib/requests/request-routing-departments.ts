import type { UnitRequestApproverKind, UnitRequestType } from "@prisma/client";

import {
  getApprovalPathForType,
  normalizeApprovalPath,
} from "@/lib/requests/approval-paths";

/**
 * Display department for the request-type picker and request summary.
 * Edit `UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT` to change routing labels without touching UI.
 */
export type UnitRequestRoutingDepartment =
  | "LEGAL"
  | "FINANCE"
  | "CUSTOMER_SERVICE"
  | "MANAGEMENT"
  | "ARCHIVE";

export const ROUTING_DEPARTMENT_DISPLAY_ORDER: UnitRequestRoutingDepartment[] = [
  "LEGAL",
  "FINANCE",
  "CUSTOMER_SERVICE",
  "MANAGEMENT",
  "ARCHIVE",
];

/** Explicit type → department the requester is sending to. */
export const UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT: Record<
  UnitRequestType,
  UnitRequestRoutingDepartment
> = {
  CONTRACT_ISSUE_OR_AMENDMENT: "LEGAL",
  GRACE_PERIOD_ANNEX: "LEGAL",
  DOCUMENT_CORRECTION: "LEGAL",
  FINISHING_PRICE_CHANGE_OR_DISCOUNT: "FINANCE",
  PAYMENT_PLAN_CHANGE: "FINANCE",
  REFUND: "FINANCE",
  SITE_VISIT: "CUSTOMER_SERVICE",
  SNAG_OR_DEFECT: "CUSTOMER_SERVICE",
  HANDOVER_APPOINTMENT: "CUSTOMER_SERVICE",
  UNIT_SWAP: "MANAGEMENT",
  ARCHIVE_CHECK: "ARCHIVE",
  ARCHIVE_FILE_REQUEST: "ARCHIVE",
};

export function routingDepartmentForRequestType(
  type: UnitRequestType
): UnitRequestRoutingDepartment {
  return UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT[type];
}

export function requestTypesGroupedByRoutingDepartment(): Array<{
  department: UnitRequestRoutingDepartment;
  types: UnitRequestType[];
}> {
  const byDept = new Map<UnitRequestRoutingDepartment, UnitRequestType[]>();
  for (const dept of ROUTING_DEPARTMENT_DISPLAY_ORDER) {
    byDept.set(dept, []);
  }
  for (const type of Object.keys(
    UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT
  ) as UnitRequestType[]) {
    const dept = UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT[type];
    byDept.get(dept)?.push(type);
  }
  return ROUTING_DEPARTMENT_DISPLAY_ORDER.map((department) => ({
    department,
    types: byDept.get(department) ?? [],
  })).filter((group) => group.types.length > 0);
}

function routingDepartmentFromFirstApprover(
  kind: UnitRequestApproverKind
): UnitRequestRoutingDepartment | null {
  switch (kind) {
    case "LEGAL":
      return "LEGAL";
    case "FINANCE":
      return "FINANCE";
    case "CS_AGENT":
      return "CUSTOMER_SERVICE";
    case "OPERATIONS":
      return "ARCHIVE";
    case "MANAGEMENT":
      return "MANAGEMENT";
    default:
      return null;
  }
}

/** Guardrail: picker departments stay aligned with the first approval step. */
export function assertRoutingDepartmentsMatchApprovalPaths(): void {
  for (const type of Object.keys(
    UNIT_REQUEST_TYPE_ROUTING_DEPARTMENT
  ) as UnitRequestType[]) {
    const first = normalizeApprovalPath(getApprovalPathForType(type))[0];
    if (!first) continue;
    const expected = routingDepartmentForRequestType(type);
    const fromPath = routingDepartmentFromFirstApprover(first);
    if (fromPath !== expected) {
      throw new Error(
        `Routing department mismatch for ${type}: config=${expected} path=${first}`
      );
    }
  }
}

/** Ordered approver kinds for UI (e.g. Finance → Management). */
export function approvalPathStepsForRequestType(
  type: UnitRequestType
): UnitRequestApproverKind[] {
  return normalizeApprovalPath(getApprovalPathForType(type));
}

export type ApprovalPathStepLabel = {
  key: UnitRequestApproverKind;
  /** enums.unitRequestApproverKind.* */
  messageKey: UnitRequestApproverKind;
};

export function approvalPathStepLabels(
  type: UnitRequestType
): ApprovalPathStepLabel[] {
  return approvalPathStepsForRequestType(type).map((key) => ({
    key,
    messageKey: key,
  }));
}