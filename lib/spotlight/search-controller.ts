/** Ignore stale async search results when a newer query was issued. */
export function shouldApplySpotlightSearchResult(
  requestId: number,
  latestRequestId: number
): boolean {
  return requestId === latestRequestId;
}