/**
 * Rows edited via Base UI selects (no input/change events) register here so the app
 * update bar can defer auto-reload. Not used by live refresh / SSE — only AppUpdateBar.
 */

const unsavedRowKeys = new Set<string>();

export function setUnsavedRowEdit(rowKey: string, unsaved: boolean): void {
  if (unsaved) unsavedRowKeys.add(rowKey);
  else unsavedRowKeys.delete(rowKey);
}

export function hasUnsavedRowEdits(): boolean {
  return unsavedRowKeys.size > 0;
}

/** Test helper. */
export function resetUnsavedRowEditsForTests(): void {
  unsavedRowKeys.clear();
}
