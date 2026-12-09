"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { updateTicketStatus } from "@/lib/actions/crm";
import { useSyncedRowValue } from "@/hooks/use-synced-row-value";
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
  onDone,
}: {
  ticketId: string;
  status: string;
  statusItems: Record<string, string>;
  saveLabel: string;
  canUseManagementOverride: boolean;
  /** Called after a successful save (leaves row edit mode). */
  onDone?: () => void;
}) {
  const tWorkflow = useTranslations("workflow");
  const { pending, notify } = useCrudToast();
  const [value, setValue] = useSyncedRowValue(
    `ticket:${ticketId}:status`,
    ticketId,
    status
  );
  const [override, setOverride] = useState(false);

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
    const result = await updateTicketStatus(formData);
    notify(result, "saved");
    if (result.success) onDone?.();
  }

  return (
    <form action={handleUpdate} className="flex flex-col gap-1.5">
      <input type="hidden" name="id" value={ticketId} />
      <input type="hidden" name="status" value={value} />
      <div className="flex flex-wrap items-center gap-1.5">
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
          <SelectTrigger className="min-w-0 flex-1 basis-24">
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