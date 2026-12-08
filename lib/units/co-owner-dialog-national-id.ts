export function isCoOwnerNationalIdDirty(
  nationalId: string,
  nationalIdOnRecord: string
): boolean {
  return nationalId.trim() !== nationalIdOnRecord.trim();
}

export function shouldPersistNationalIdOnDialogClose(
  createdClientId: string | null,
  nationalId: string,
  nationalIdOnRecord: string
): boolean {
  return (
    createdClientId != null &&
    isCoOwnerNationalIdDirty(nationalId, nationalIdOnRecord)
  );
}
