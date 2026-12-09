/**
 * Reload for an update without losing the user's place: the URL (filters, tab, page) is
 * kept by the reload itself; the scroll position of the main content is saved here and
 * restored once after the reload.
 */
const PLACE_KEY = "njd:update-reload";
/** A saved place older than this is ignored. */
const PLACE_MAX_AGE_MS = 60_000;

type SavedPlace = { path: string; scroll: number; at: number; automatic: boolean };

function scrollContainer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="sidebar-inset"]');
}

function readPlace(): SavedPlace | null {
  try {
    const raw = window.sessionStorage.getItem(PLACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlace>;
    if (typeof parsed.path !== "string" || typeof parsed.at !== "number") return null;
    return {
      path: parsed.path,
      scroll: typeof parsed.scroll === "number" ? parsed.scroll : 0,
      at: parsed.at,
      automatic: parsed.automatic === true,
    };
  } catch {
    return null;
  }
}

/** When this tab last reloaded itself for an update (loop guard). */
export function readLastAutoReloadAt(): number | null {
  const place = readPlace();
  return place?.automatic ? place.at : null;
}

export function reloadForUpdate(options: { automatic: boolean }) {
  try {
    const container = scrollContainer();
    const place: SavedPlace = {
      path: window.location.pathname + window.location.search,
      scroll: container ? container.scrollTop : window.scrollY,
      at: Date.now(),
      automatic: options.automatic,
    };
    window.sessionStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // storage full or blocked: reload anyway
  }
  window.location.reload();
}

/** After a reload: put the scroll position back (once), keep the loop-guard timestamp. */
export function consumeSavedPlace() {
  const place = readPlace();
  if (!place) return;
  const now = Date.now();
  if (now - place.at > PLACE_MAX_AGE_MS) {
    try {
      window.sessionStorage.removeItem(PLACE_KEY);
    } catch {
      // ignore
    }
    return;
  }
  if (place.path !== window.location.pathname + window.location.search || place.scroll <= 0) {
    return;
  }
  const restore = () => {
    const container = scrollContainer();
    if (container) container.scrollTop = place.scroll;
    else window.scrollTo(0, place.scroll);
  };
  window.requestAnimationFrame(() => window.setTimeout(restore, 50));
  // Keep `at` for the loop guard, but never restore twice.
  try {
    window.sessionStorage.setItem(PLACE_KEY, JSON.stringify({ ...place, scroll: 0 }));
  } catch {
    // ignore
  }
}
