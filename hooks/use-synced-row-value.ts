"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  resolveRowValueAfterServerChange,
  shouldResetRowFormForTicket,
} from "@/lib/cases/synced-row-value";
import { setUnsavedRowEdit } from "@/lib/live-refresh/unsaved-row-edits";

/** Keeps a row control in sync with the server unless the user has edited it. */
export function useSyncedRowValue(
  rowKey: string,
  ticketId: string,
  serverValue: string
): [string, (next: string) => void] {
  const [value, setValue] = useState(serverValue);
  const previousTicketId = useRef<string | null>(null);
  const lastServerValue = useRef(serverValue);

  useEffect(() => {
    setUnsavedRowEdit(rowKey, value !== serverValue);
  }, [rowKey, value, serverValue]);

  useEffect(() => {
    return () => setUnsavedRowEdit(rowKey, false);
  }, [rowKey]);

  useEffect(() => {
    if (shouldResetRowFormForTicket(ticketId, previousTicketId.current)) {
      setValue(serverValue);
      lastServerValue.current = serverValue;
      previousTicketId.current = ticketId;
      return;
    }

    if (serverValue === lastServerValue.current) {
      return;
    }

    const previousServerValue = lastServerValue.current;
    lastServerValue.current = serverValue;

    setValue((local) =>
      resolveRowValueAfterServerChange({
        localValue: local,
        previousServerValue,
        nextServerValue: serverValue,
        userEdited: local !== previousServerValue,
      }).localValue
    );
  }, [ticketId, serverValue]);

  const setValueFromUser = useCallback((next: string) => {
    setValue(next);
  }, []);

  return [value, setValueFromUser];
}
