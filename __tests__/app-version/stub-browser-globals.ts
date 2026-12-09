import { vi } from "vitest";

type Snapshot = {
  hadDocument: boolean;
  document: unknown;
  hadNavigator: boolean;
  navigator: unknown;
};

let snapshot: Snapshot | null = null;

/** Minimal document/navigator for version-client checks in pure Node vitest. */
export function stubVersionCheckBrowserGlobals(
  options: { visible?: boolean; online?: boolean } = {}
) {
  const visible = options.visible ?? true;
  const online = options.online ?? true;
  snapshot = {
    hadDocument: "document" in globalThis,
    document: (globalThis as { document?: unknown }).document,
    hadNavigator: "navigator" in globalThis,
    navigator: (globalThis as { navigator?: unknown }).navigator,
  };
  vi.stubGlobal("document", {
    visibilityState: visible ? "visible" : "hidden",
  });
  vi.stubGlobal("navigator", { onLine: online });
}

export function unstubVersionCheckBrowserGlobals() {
  if (!snapshot) return;
  const saved = snapshot;
  snapshot = null;
  if (saved.hadDocument) {
    vi.stubGlobal("document", saved.document);
  } else {
    delete (globalThis as { document?: unknown }).document;
  }
  if (saved.hadNavigator) {
    vi.stubGlobal("navigator", saved.navigator);
  } else {
    delete (globalThis as { navigator?: unknown }).navigator;
  }
}