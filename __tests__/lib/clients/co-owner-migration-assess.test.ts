import { describe, expect, it } from "vitest";

import { assessOwnerNameForCoOwnerMigration } from "@/lib/clients/co-owner-migration-assess";

describe("co-owner migration assess", () => {
  it("returns primary and co-owners for valid slash names", () => {
    const result = assessOwnerNameForCoOwnerMigration(
      "أحمد سمير مثال / سارة علي تجربة"
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.primary).toBe("أحمد سمير مثال");
      expect(result.coOwners).toEqual(["سارة علي تجربة"]);
    }
  });

  it("rejects note markers", () => {
    expect(assessOwnerNameForCoOwnerMigration("اسم / ملحق عقد").ok).toBe(false);
    expect(assessOwnerNameForCoOwnerMigration("اسم / ولاية").ok).toBe(false);
  });
});