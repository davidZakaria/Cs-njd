export type CallLogInboxFilter = "all" | "awaiting_cs_reply" | "under_review";

type ReplyLike = { callLogReply?: { kind: string } | null };

/**
 * Filter predicate for the call-log inbox chips. Items without reply info are
 * treated as awaiting (same behaviour as the original inline predicate).
 */
export function matchesCallLogInboxFilter(
  item: ReplyLike,
  filter: CallLogInboxFilter
): boolean {
  if (filter === "all") return true;
  if (!item.callLogReply) {
    return filter === "awaiting_cs_reply";
  }
  return item.callLogReply.kind === filter;
}

/**
 * Chip counts, derived with the same predicate as the filtered list so the
 * number on a chip always equals the number of cards shown when it is selected.
 */
export function countCallLogInboxFilters(items: ReplyLike[]): Record<
  CallLogInboxFilter,
  number
> {
  return {
    all: items.length,
    awaiting_cs_reply: items.filter((item) =>
      matchesCallLogInboxFilter(item, "awaiting_cs_reply")
    ).length,
    under_review: items.filter((item) =>
      matchesCallLogInboxFilter(item, "under_review")
    ).length,
  };
}
