"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { updateTicketStatus } from "@/lib/actions/crm";
import { shouldResetRowFormForTicket } from "@/lib/cases/ticket-row-form-state";
import { useRowServerDriftDirty } from "@/hooks/use-row-server-drift-dirty";
import { useCrudToast } from "@/hooks/use-crud-toast";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  confirmManagementOverride,
  ManagementOverrideCheckbox,
} from "@/components/workflow/management-override-field";

const TICKET_STATUSES = ["PENDING", "ENGINEERING", "LEGAL", "RESOLVED"] as const;

export function TicketStatusForm({
  ticketId,
  status,
  statusItems,
  saveLabel,
  canUseManagementOverride,
}: {
  ticketId: string;
  status: string;
  statusItems: Record<string, string>;
  saveLabel: string;
  canUseManagementOverride: boolean;
}) {
  const tWorkflow = useTranslations("workflow");
  const { pending, notify } = useCrudToast();
  const [value, setValue] = useState(status);
  const [override, setOverride] = useState(false);
  const previousTicketId = useRef<string | null>(null);

  useEffect(() => {
    if (shouldResetRowFormForTicket(ticketId, previousTicketId.current)) {
      setValue(status);
      setOverride(false);
      previousTicketId.current = ticketId;
    }
  }, [ticketId, status]);

  useRowServerDriftDirty(`ticket:${ticketId}:status`, value, status);

  async function handleUpdate(formData: FormData) {
    if (
      !confirmManagementOverride(
        value,
        override,
        tWorkflow("override.confirm")
      )
    ) {
      return;
    }
    notify(await updateTicketStatus(formData), "saved");
  }

  return (
    <form action={handleUpdate} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={ticketId} />
      <input type="hidden" name="status" value={value} />
      <div className="flex flex-wrap gap-2">
        <Select
          value={value}
          onValueChange={(next) => {
            if (next != null) {
              setValue(next);
              if (next !== "RESOLVED") setOverride(false);
            }
          }}
          items={statusItems}
        >
          <SelectTrigger className="w-[9.5rem]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TICKET_STATUSES.map((ticketStatus) => (
              <SelectItem key={ticketStatus} value={ticketStatus}>
                {statusItems[ticketStatus]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" disabled={pending}>
          {saveLabel}
        </Button>
      </div>
      <ManagementOverrideCheckbox
        visible={canUseManagementOverride && value === "RESOLVED"}
        checked={override}
        onCheckedChange={setOverride}
      />
    </form>
  );
}