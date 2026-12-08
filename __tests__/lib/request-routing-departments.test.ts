import { describe, expect, it } from "vitest";

import { assertRoutingDepartmentsMatchApprovalPaths } from "@/lib/requests/request-routing-departments";

describe("request routing departments", () => {
  it("matches first approval step for every request type", () => {
    expect(() => assertRoutingDepartmentsMatchApprovalPaths()).not.toThrow();
  });
});