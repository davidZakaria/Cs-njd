import { describe, expect, it, vi } from "vitest";

import { printInlinePdfInHiddenIframe } from "@/lib/official-documents/print-inline-pdf";

describe("printInlinePdfInHiddenIframe", () => {
  it("calls contentWindow.print when the hidden iframe loads", () => {
    const printSpy = vi.fn();
    const focusSpy = vi.fn();
    const removeSpy = vi.fn();
    const appendChildSpy = vi.fn();

    let loadHandler: (() => void) | null = null;
    const iframe = {
      setAttribute: vi.fn(),
      style: {} as CSSStyleDeclaration,
      src: "",
      contentWindow: {
        focus: focusSpy,
        print: printSpy,
      },
      remove: removeSpy,
      set onload(handler: () => void) {
        loadHandler = handler;
      },
      get onload() {
        return loadHandler ?? (() => {});
      },
    };

    const setTimeoutSpy = vi.fn();

    printInlinePdfInHiddenIframe("/api/units/u1/generated-documents/d1?disposition=inline", {
      document: {
        createElement: vi.fn((tag: string) => {
          if (tag !== "iframe") throw new Error(tag);
          return iframe;
        }),
        body: { appendChild: appendChildSpy },
      } as unknown as Document,
      window: { open: vi.fn() } as unknown as Window,
      setTimeout: setTimeoutSpy as unknown as typeof window.setTimeout,
    });

    expect(iframe.src).toBe(
      "/api/units/u1/generated-documents/d1?disposition=inline"
    );
    expect(appendChildSpy).toHaveBeenCalledWith(iframe);

    iframe.onload();

    expect(focusSpy).toHaveBeenCalled();
    expect(printSpy).toHaveBeenCalled();
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1000);
  });
});