import { cn } from "@/lib/utils";

/** Visually matches disabled inputs but keeps text selectable/copyable. */
export const readOnlyDisplayInputClassName =
  "read-only:cursor-text read-only:bg-input/50 read-only:opacity-50 dark:read-only:bg-input/80";

export function readOnlyDisplayInputProps(editable: boolean, pending: boolean) {
  if (editable) {
    return {
      disabled: pending,
      readOnly: false as const,
      className: undefined as string | undefined,
    };
  }
  return {
    disabled: false as const,
    readOnly: true as const,
    className: cn(readOnlyDisplayInputClassName),
  };
}
