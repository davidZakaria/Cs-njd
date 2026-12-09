/**
 * Row ticket status/agent controls keep local state across soft refresh.
 * Only adopt a new server value when the row identity changes (pagination/filter),
 * not when the parent re-renders with the same ticket id.
 */
export function shouldResetRowFormForTicket(
  ticketId: string,
  previousTicketId: string | null
): boolean {
  return previousTicketId !== ticketId;
}
