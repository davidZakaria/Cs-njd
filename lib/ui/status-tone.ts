/** Shared colour language for status pills (tokens live in app/globals.css). */
export type StatusTone =
  | "success"
  | "warning"
  | "info"
  | "legal"
  | "danger"
  | "neutral";

/** Case (ticket) status → pill tone. Unknown values stay neutral. */
export function ticketStatusTone(status: string): StatusTone {
  switch (status) {
    case "PENDING":
      return "warning";
    case "ENGINEERING":
      return "info";
    case "LEGAL":
      return "legal";
    case "RESOLVED":
      return "success";
    default:
      return "neutral";
  }
}
