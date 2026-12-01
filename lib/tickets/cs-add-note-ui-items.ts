import {
  CS_NOTE_KINDS,
  OUTBOUND_CALL_OUTCOMES,
  type CsNoteKindPicker,
} from "@/lib/tickets/cs-note-kind";

export type CsDepartmentMode = "link" | "create";

export function buildCsNoteKindSelectItems(
  labelForKind: (kind: CsNoteKindPicker) => string
): Record<string, string> {
  return Object.fromEntries(
    CS_NOTE_KINDS.map((kind) => [kind, labelForKind(kind)])
  ) as Record<string, string>;
}

export function buildOutboundOutcomeSelectItems(
  labelForOutcome: (outcome: string) => string
): Record<string, string> {
  return Object.fromEntries(
    OUTBOUND_CALL_OUTCOMES.map((outcome) => [
      outcome,
      labelForOutcome(outcome),
    ])
  );
}

export function buildDepartmentModeLabels(
  linkLabel: string,
  createLabel: string
): Record<CsDepartmentMode, string> {
  return { link: linkLabel, create: createLabel };
}

export function buildOpenUnitRequestSelectItems(
  options: Array<{ id: string; label: string }>
): Record<string, string> {
  return Object.fromEntries(options.map((row) => [row.id, row.label]));
}

/** Selected value must not render as the raw enum/key in the trigger. */
export function selectTriggerLabel(
  items: Record<string, string>,
  value: string | null | undefined
): string {
  if (value == null || value === "") return "";
  const label = items[value];
  if (label != null && label !== "") return label;
  return value;
}

export function selectItemsNeverEqualKeys(items: Record<string, string>): boolean {
  return Object.entries(items).every(([key, label]) => label !== key);
}