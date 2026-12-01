import { describe, expect, it } from "vitest";

import {
  buildCsNoteKindSelectItems,
  buildDepartmentModeLabels,
  buildOutboundOutcomeSelectItems,
  selectItemsNeverEqualKeys,
  selectTriggerLabel,
} from "@/lib/tickets/cs-add-note-ui-items";

describe("CS add-note select labels", () => {
  it("maps note kinds to human labels, not enum keys", () => {
    const items = buildCsNoteKindSelectItems((kind) =>
      kind === "OUTBOUND_CALL" ? "Outbound call" : "General follow-up"
    );
    expect(selectItemsNeverEqualKeys(items)).toBe(true);
    expect(selectTriggerLabel(items, "OUTBOUND_CALL")).toBe("Outbound call");
    expect(selectTriggerLabel(items, "OUTBOUND_CALL")).not.toBe("OUTBOUND_CALL");
  });

  it("maps outbound outcomes to labels", () => {
    const labels: Record<string, string> = {
      ANSWERED: "Answered",
      NO_ANSWER: "No answer",
      UNREACHABLE: "Unreachable",
    };
    const items = buildOutboundOutcomeSelectItems(
      (outcome) => labels[outcome] ?? outcome
    );
    expect(selectItemsNeverEqualKeys(items)).toBe(true);
    expect(selectTriggerLabel(items, "NO_ANSWER")).toBe("No answer");
    expect(selectTriggerLabel(items, "NO_ANSWER")).not.toBe("NO_ANSWER");
  });

  it("maps department mode to localized strings", () => {
    const items = buildDepartmentModeLabels(
      "Link to an open request",
      "New request"
    );
    expect(selectTriggerLabel(items, "link")).toBe("Link to an open request");
    expect(selectTriggerLabel(items, "link")).not.toBe("link");
    expect(selectTriggerLabel(items, "create")).toBe("New request");
  });
});