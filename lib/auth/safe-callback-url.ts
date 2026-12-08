/**
 * Accepts same-origin relative callback paths only (blocks open redirects).
 */
export function resolveSafeCallbackPath(
  raw: string | null | undefined,
  origin: string
): string | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();

  try {
    const url = trimmed.startsWith("/")
      ? new URL(trimmed, origin)
      : new URL(trimmed);
    if (url.origin !== origin) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}