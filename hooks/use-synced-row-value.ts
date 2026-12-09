"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  isRowServerDrifted,
  resolveRowValueAfterServerChange,
  shouldResetRowFormForTicket,
} from "@/lib/cases/synced-row-value";
import { setRowServerDrift } from "@/lib/live-refresh/row-server-drift";

/** Keeps a row control in sync with the server unless the user has edited it. */
export function useSyncedRowValue(
  rowKey: string,
  ticketId: string,
  serverValue: string
): [string, (next: string) => void] {
  const [value, setValue] = useState(serverValue);
  const previousTicketId = useRef<string | null>(null);
  const lastServerValue = useRef(serverValue);
  const userEdited = useRef(false);

  useEffect(() => {
    if (shouldResetRowFormForTicket(ticketId, previousTicketId.current)) {
      setValue(serverValue);
      userEdited.current = false;
      lastServerValue.current = serverValue;
      previousTicketId.current = ticketId;
      setRowServerDrift(rowKey, false);
      return;
    }

    if (serverValue === lastServerValue.current) {
      return;
    }

    const previousServerValue = lastServerValue.current;
    lastServerValue.current = serverValue;

    setValue((local) => {
      const resolved = resolveRowValueAfterServerChange({
        localValue: local,
        previousServerValue,
        nextServerValue: serverValue,
        userEdited: userEdited.current,
      });
      userEdited.current = resolved.userEdited;
      setRowServerDrift(rowKey, resolved.drifted);
      return resolved.localValue;
    });
  }, [ticketId, serverValue, rowKey]);

  useEffect(() => {
    setRowServerDrift(
      rowKey,
      isRowServerDrifted(userEdited.current, value, serverValue)
    );
  }, [value, serverValue, rowKey]);

  const setValueFromUser = useCallback((next: string) => {
    userEdited.current = true;
    setValue(next);
  }, []);

  return [value, setValueFromUser];
}
