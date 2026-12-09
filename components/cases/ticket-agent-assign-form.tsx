"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { assignTicketAgent } from "@/lib/actions/crm";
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
  const [value, setValue] = useState(serverValue);
  const previousTicketId = useRef<string | null>(null);

  useEffect(() => {
    if (shouldResetRowFormForTicket(ticketId, previousTicketId.current)) {
      setValue(serverValue);
      previousTicketId.current = ticketId;
    }
  }, [ticketId, serverValue]);

  useRowServerDriftDirty(`ticket:${ticketId}:agent`, value, serverValue);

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
        <SelectTrigger className="w-[11rem]">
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
}: {
  ticketId: string;
  agentId: string | null;
  agentName: string;
  agents: Array<{ id: string; name: string }>;
  assignLabel: string;
  unassignedLabel: string;
  formatStaffName: (name: string) => string;
}) {
  const { pending, notify } = useCrudToast();

  async function handleAssign(formData: FormData) {
    notify(await assignTicketAgent(formData), "assigned");
  }

  return (
    <form action={handleAssign} className="flex flex-wrap items-center gap-2">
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