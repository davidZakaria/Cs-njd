import { shouldResetRowFormForTicket } from "@/lib/cases/ticket-row-form-state";

/**
 * When the server prop changes on a row the user did not edit, adopt the new value.
 * When the user has diverged from the previous server value, keep their choice until
 * they match the current server value again (unsaved row edits do not pause page refresh).
 */
export function resolveRowValueAfterServerChange(input: {
  localValue: string;
  previousServerValue: string;
  nextServerValue: string;
  /** True when `localValue` already differed from `previousServerValue` before this refresh. */
  userEdited: boolean;
}): { localValue: string; userEdited: boolean } {
  if (input.nextServerValue === input.previousServerValue) {
    return {
      localValue: input.localValue,
      userEdited: input.localValue !== input.nextServerValue,
    };
  }
  if (!input.userEdited || input.localValue === input.previousServerValue) {
    return {
      localValue: input.nextServerValue,
      userEdited: false,
    };
  }
  return {
    localValue: input.localValue,
    userEdited: input.localValue !== input.nextServerValue,
  };
}

/** User has an unsaved pick that differs from the last server-rendered value (display-only; does not pause refresh). */
export function hasUnsavedRowValueDiff(localValue: string, serverValue: string): boolean {
  return localValue !== serverValue;
}

export { shouldResetRowFormForTicket };
