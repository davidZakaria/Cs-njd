/** Rows with unsaved edits that differ from the last server-rendered value. */
const driftedRows = new Set<string>();

export function setRowServerDrift(rowKey: string, drifted: boolean): void {
  if (drifted) driftedRows.add(rowKey);
  else driftedRows.delete(rowKey);
}

export function hasRowServerDrift(): boolean {
  return driftedRows.size > 0;
}

export function clearRowServerDriftForTests(): void {
  driftedRows.clear();
}
