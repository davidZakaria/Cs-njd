import { describe, expect, it } from "vitest";

import { documentPrimaryOwnerJoinedName } from "@/lib/clients/document-owner-display-name";
import { buildOfficialDocumentMergeFields } from "@/lib/official-documents/merge-fields";
import { buildOfficialHandoverFieldValues } from "@/lib/official-documents/handover/field-values";
import type { UnitMergeInput } from "@/lib/official-documents/merge-fields";

const baseClientFields = {
  phone1: null,
  phone2: null,
  address1: null,
  address2: null,
  phones: [] as { id: string; phone: string; sortOrder: number }[],
  addresses: [] as { id: string; address: string; sortOrder: number }[],
};

function mergedUnitFixture(mergedName: string): UnitMergeInput {
  const client = {
    name: mergedName,
    nationalId: "29001011234567",
    email: "fake@example.test",
    ...baseClientFields,
  };
  return {
    unitCode: "FAKE-101",
    area: 120,
    gracePeriod: null,
    contractPricePerMeter: null,
    swapOutgoingUnitCode: null,
    swapOutgoingProjectName: null,
    swappedFromUnitCode: null,
    swappedFromProjectName: null,
    project: { name: "Fake Project" },
    client,
    unitClients: [{ role: "PRIMARY", position: 0, client }],
    contractWorkflow: {
      contractDate: new Date("2025-01-10"),
      deliveryDate: new Date("2026-06-15"),
    },
    finishing: null,
  };
}

function splitUnitFixture(): UnitMergeInput {
  const primary = {
    name: "Sample Owner One",
    nationalId: "29001011234567",
    email: "fake@example.test",
    ...baseClientFields,
    phones: [{ id: "p1", phone: "+20100000000", sortOrder: 0 }],
    addresses: [{ id: "a1", address: "Fake Address", sortOrder: 0 }],
  };
  const coOwner = {
    name: "Sample Owner Two",
    nationalId: null,
    email: null,
    ...baseClientFields,
    phones: [],
    addresses: [],
  };
  return {
    unitCode: "FAKE-101",
    area: 120,
    gracePeriod: null,
    contractPricePerMeter: null,
    swapOutgoingUnitCode: null,
    swapOutgoingProjectName: null,
    swappedFromUnitCode: null,
    swappedFromProjectName: null,
    project: { name: "Fake Project" },
    client: primary,
    unitClients: [
      { role: "PRIMARY", position: 0, client: primary },
      { role: "CO_OWNER", position: 1, client: coOwner },
    ],
    contractWorkflow: {
      contractDate: new Date("2025-01-10"),
      deliveryDate: new Date("2026-06-15"),
    },
    finishing: null,
  };
}

describe("documentPrimaryOwnerJoinedName", () => {
  it("returns merged legacy client.name unchanged", () => {
    const merged = "Sample Owner One / Sample Owner Two";
    expect(
      documentPrimaryOwnerJoinedName({
        client: { name: merged },
        unitClients: [{ role: "PRIMARY", client: { name: merged } }],
      })
    ).toBe(merged);
  });

  it("re-joins split primary and co-owner with slash spacing", () => {
    expect(
      documentPrimaryOwnerJoinedName({
        client: { name: "Sample Owner One" },
        unitClients: [
          { role: "PRIMARY", position: 0, client: { name: "Sample Owner One" } },
          { role: "CO_OWNER", position: 1, client: { name: "Sample Owner Two" } },
        ],
      })
    ).toBe("Sample Owner One / Sample Owner Two");
  });
});

describe("official document owner names after split", () => {
  const merged = "Sample Owner One / Sample Owner Two";
  const beforeMerged = mergedUnitFixture(merged);
  const afterSplit = splitUnitFixture();

  beforeMerged.client!.phones = [
    { id: "p1", phone: "+20100000000", sortOrder: 0 },
  ];
  beforeMerged.client!.addresses = [
    { id: "a1", address: "Fake Address", sortOrder: 0 },
  ];
  beforeMerged.unitClients[0]!.client = beforeMerged.client!;

  it("keeps identical handover owner1/owner2 merge values", () => {
    const before = buildOfficialHandoverFieldValues(beforeMerged, "ar");
    const after = buildOfficialHandoverFieldValues(afterSplit, "ar");
    expect(after.values.owner1_name).toBe(before.values.owner1_name);
    expect(after.values.owner2_name).toBe(before.values.owner2_name);
    expect(after.handoverFields.clientName).toBe(before.handoverFields.clientName);
    expect(after.handoverFields.clientName2).toBe(before.handoverFields.clientName2);
  });

  it("keeps identical primaryOwnerName in general merge fields", () => {
    const before = buildOfficialDocumentMergeFields(beforeMerged, "ar");
    const after = buildOfficialDocumentMergeFields(afterSplit, "ar");
    expect(after.primaryOwnerName).toBe(before.primaryOwnerName);
    expect(before.primaryOwnerName).toBe(merged);
  });
});