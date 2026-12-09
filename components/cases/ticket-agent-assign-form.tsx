"use client";

import { useMemo } from "react";
import { assignTicketAgent } from "@/lib/actions/crm";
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

function TicketAgentSelect({
  ticketId,
  agentId,
  agentName,
  agents,
  unassignedLabel,
  formatStaffName,
}: {
  ticketId: string;
  agentId: string | null;
  agentName: string;
  agents: Array<{ id: string; name: string }>;
  unassignedLabel: string;
  formatStaffName: (name: string) => string;
}) {
  const items = useMemo(() => {
    const map: Record<string, string> = { unassigned: unassignedLabel };
    for (const agent of agents) {
      map[agent.id] = formatStaffName(agent.name);
    }
    if (agentId && agentName && !map[agentId]) {
      map[agentId] = formatStaffName(agentName);
    }
    return map;
  }, [agentId, agentName, agents, formatStaffName, unassignedLabel]);

  const serverValue = agentId && items[agentId] ? agentId : "unassigned";
  const [value, setValue] = useSyncedRowValue(
    `ticket:${ticketId}:agent`,
    ticketId,
    serverValue
  );

  return (
    <>
      <input type="hidden" name="agentId" value={value} />
      <Select
        value={value}
        onValueChange={(next) => {
          if (next != null) setValue(next);
        }}
        items={items}
      >
        <SelectTrigger className="w-full min-w-0 max-w-[11rem]">
          <SelectValue placeholder={unassignedLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="unassigned">{unassignedLabel}</SelectItem>
          {agents.map((agent) => (
            <SelectItem key={agent.id} value={agent.id}>
              {formatStaffName(agent.name)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

export function TicketAgentAssignForm({
  ticketId,
  agentId,
  agentName,
  agents,
  assignLabel,
  unassignedLabel,
  formatStaffName,
  onDone,
}: {
  ticketId: string;
  agentId: string | null;
  agentName: string;
  agents: Array<{ id: string; name: string }>;
  assignLabel: string;
  unassignedLabel: string;
  formatStaffName: (name: string) => string;
  /** Called after a successful assignment (e.g. to leave row edit mode). */
  onDone?: () => void;
}) {
  const { pending, notify } = useCrudToast();

  async function handleAssign(formData: FormData) {
    const result = await assignTicketAgent(formData);
    notify(result, "assigned");
    if (result.success) onDone?.();
  }

  return (
    <form action={handleAssign} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={ticketId} />
      <TicketAgentSelect
        ticketId={ticketId}
        agentId={agentId}
        agentName={agentName}
        agents={agents}
        unassignedLabel={unassignedLabel}
        formatStaffName={formatStaffName}
      />
      <Button type="submit" size="sm" disabled={pending}>
        {assignLabel}
      </Button>
    </form>
  );
}
