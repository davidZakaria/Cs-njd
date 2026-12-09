import { shouldResetRowFormForTicket } from "@/lib/cases/ticket-row-form-state";

/**
 * When the server prop changes on a row the user did not edit, adopt the new value.
 * When the user has diverged from the previous server value, keep their choice and
 * mark the row as drifted (blocks live refresh until save or revert).
 */
export function resolveRowValueAfterServerChange(input: {
  localValue: string;
  previousServerValue: string;
  nextServerValue: string;
  userEdited: boolean;
}): { localValue: string; userEdited: boolean; drifted: boolean } {
  if (input.nextServerValue === input.previousServerValue) {
    return {
      localValue: input.localValue,
      userEdited: input.userEdited,
      drifted: input.userEdited && input.localValue !== input.nextServerValue,
    };
  }
  if (!input.userEdited || input.localValue === input.previousServerValue) {
    return {
      localValue: input.nextServerValue,
      userEdited: false,
      drifted: false,
    };
  }
  return {
    localValue: input.localValue,
    userEdited: true,
    drifted: input.localValue !== input.nextServerValue,
  };
}

export function isRowServerDrifted(userEdited: boolean, localValue: string, serverValue: string): boolean {
  return userEdited && localValue !== serverValue;
}

export { shouldResetRowFormForTicket };
