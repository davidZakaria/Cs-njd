"use client";

import { useState } from "react";

/**
 * Returns the previous reference while the new value has identical content.
 *
 * A live refresh re-sends every server prop as brand-new arrays and objects. Without this,
 * effects and memos that list such a prop as a dependency would re-run on every refresh
 * even though nothing changed (and could reset filters the user had picked).
 * Only use it for small, JSON-serializable values.
 */
export function useStableValue<T>(value: T): T {
  const [stable, setStable] = useState(value);
  if (stable !== value && JSON.stringify(stable) !== JSON.stringify(value)) {
    setStable(value);
    return value;
  }
  return stable;
}
