type PrintInlinePdfDeps = {
  document: Document;
  window: Window;
  setTimeout: typeof window.setTimeout;
};

export function printInlinePdfInHiddenIframe(
  inlineUrl: string,
  deps: PrintInlinePdfDeps = {
    document,
    window,
    setTimeout: window.setTimeout.bind(window),
  }
) {
  const iframe = deps.document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText =
    "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
  iframe.src = inlineUrl;

  const remove = () => {
    iframe.remove();
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) {
        throw new Error("Missing iframe window");
      }
      win.focus();
      win.print();
      deps.setTimeout(remove, 1000);
    } catch {
      remove();
      deps.window.open(inlineUrl, "_blank", "noopener,noreferrer");
    }
  };

  deps.document.body.appendChild(iframe);
}