"use client";

import { useEffect } from "react";

import { setRowServerDrift } from "@/lib/live-refresh/row-server-drift";

/** Marks the row busy for live refresh while `localValue` differs from the server prop. */
export function useRowServerDriftDirty(
  rowKey: string,
  localValue: string,
  serverValue: string
): void {
  useEffect(() => {
    const drifted = localValue !== serverValue;
    setRowServerDrift(rowKey, drifted);
    return () => setRowServerDrift(rowKey, false);
  }, [rowKey, localValue, serverValue]);
}