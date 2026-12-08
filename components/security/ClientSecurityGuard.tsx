"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

/** Returns true for shortcuts that open devtools, view source, or print the page. */
export function isBlockedSecurityShortcut(event: KeyboardEvent): boolean {
  const key = event.key;
  const ctrl = event.ctrlKey || event.metaKey;
  const shift = event.shiftKey;
  const alt = event.altKey;

  return (
    key === "F12" ||
    (ctrl && shift && (key === "I" || key === "J" || key === "C")) ||
    (ctrl && key === "U") ||
    (ctrl && key === "P") ||
    (event.metaKey && alt && key === "i") ||
    key === "PrintScreen"
  );
}

/**
 * Client-side deterrence only — cannot stop determined users from bypassing
 * DevTools or OS-level screenshots. Staff can select, copy, and paste in forms
 * and readable CRM text; copy/paste shortcuts are not blocked.
 */
export function ClientSecurityGuard({ userEmail }: { userEmail: string }) {
  const t = useTranslations("security");

  useEffect(() => {
    function notifyBlocked() {
      toast.warning(t("actionBlocked"));
    }

    function onKeyDown(event: KeyboardEvent) {
      if (isBlockedSecurityShortcut(event)) {
        event.preventDefault();
        notifyBlocked();
      }
    }

    async function onKeyUp(event: KeyboardEvent) {
      if (event.key !== "PrintScreen") return;
      try {
        await navigator.clipboard.writeText("Screenshots disabled");
      } catch {
        // Clipboard API may be unavailable.
      }
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, [t]);

  const watermarkText = userEmail.trim() || "NJD CRM";

  return (
    <>
      <style jsx global>{`
        @media print {
          body {
            display: none !important;
          }
        }
      `}</style>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[9999] flex flex-wrap overflow-hidden opacity-[0.03] select-none"
      >
        {Array.from({ length: 48 }).map((_, index) => (
          <span
            key={index}
            className="rotate-[-24deg] px-8 py-6 text-sm font-medium whitespace-nowrap"
          >
            {watermarkText}
          </span>
        ))}
      </div>
    </>
  );
}