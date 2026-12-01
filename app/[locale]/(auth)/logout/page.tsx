"use client";

import { Suspense, useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import { Loader2 } from "lucide-react";

import { resolveLocale } from "@/lib/auth-redirect";
import { PENDING_TWO_FACTOR_EXPIRED_REASON } from "@/lib/auth/pending-two-factor";

function LogoutPageContent() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;

    const reason = searchParams.get("reason");
    const explicitSignOut = searchParams.get("signout") === "1";
    const loginReason = explicitSignOut
      ? "signout"
      : reason === PENDING_TWO_FACTOR_EXPIRED_REASON
        ? PENDING_TWO_FACTOR_EXPIRED_REASON
        : reason === "session_expired"
          ? "session_expired"
          : "signout";

    void signOut({ redirect: false }).then(() => {
      const targetLocale = resolveLocale(locale);
      const query =
        loginReason === "signout"
          ? "signout=1"
          : `reason=${encodeURIComponent(loginReason)}`;
      window.location.assign(`/${targetLocale}/login?${query}`);
    });
  }, [locale, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <p>{t("loggingOut")}</p>
      </div>
    </div>
  );
}

export default function LogoutPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center p-4">
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <LogoutPageContent />
    </Suspense>
  );
}