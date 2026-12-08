"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { signIn, getSession, signOut, useSession } from "next-auth/react";
import { AlertCircle } from "lucide-react";

import {
  resolveLoginSuccessRedirect,
  resolveLocale,
} from "@/lib/auth-redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { JCommunitiesLogo } from "@/components/brand/j-communities-logo";
import { ACCOUNT_DISABLED_ERROR } from "@/lib/auth/error-codes";
import {
  loginAllowsIncompleteSession,
  PENDING_TWO_FACTOR_EXPIRED_REASON,
} from "@/lib/auth/pending-two-factor";
import { AUTH_RATE_LIMIT_ERROR } from "@/lib/security/rate-limit";

async function waitForSession(maxAttempts = 15) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const session = await getSession();
    if (session?.user?.role) {
      return session;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

export default function LoginForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const sessionExpiredHandled = useRef(false);

  useEffect(() => {
    const reason = searchParams.get("reason");
    const shouldReauth =
      searchParams.get("signout") === "1" ||
      reason === "session_expired" ||
      reason === PENDING_TWO_FACTOR_EXPIRED_REASON;

    if (shouldReauth && !sessionExpiredHandled.current) {
      sessionExpiredHandled.current = true;
      void signOut({ redirect: false }).then(() => {
        if (reason === PENDING_TWO_FACTOR_EXPIRED_REASON) {
          setInfo(t("loginTwoFactorPendingExpired"));
        } else if (reason === "session_expired") {
          setInfo(t("loginSessionExpired"));
        }
      });
    }
  }, [searchParams, t]);

  useEffect(() => {
    if (status !== "authenticated" || !session?.user?.role) {
      return;
    }

    if (loginAllowsIncompleteSession(searchParams)) {
      return;
    }

    window.location.assign(
      resolveLoginSuccessRedirect(
        resolveLocale(locale),
        {
          requiresPasswordChange: session.user.requiresPasswordChange,
          needs2FASetup: session.user.needs2FASetup,
          twoFactorVerified: session.user.twoFactorVerified,
          role: session.user.role,
        },
        searchParams.get("callbackUrl"),
        window.location.origin
      )
    );
  }, [locale, searchParams, session, status]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfo("");

    try {
      const formData = new FormData(e.currentTarget);
      const email = String(formData.get("email")).trim();
      const password = String(formData.get("password"));

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (!result || result.error || result.ok === false) {
        const rateLimited =
          result?.error === AUTH_RATE_LIMIT_ERROR ||
          result?.code === AUTH_RATE_LIMIT_ERROR ||
          String(result?.error ?? "").includes(AUTH_RATE_LIMIT_ERROR);
        const accountDisabled =
          result?.error === ACCOUNT_DISABLED_ERROR ||
          result?.code === ACCOUNT_DISABLED_ERROR ||
          String(result?.error ?? "").includes(ACCOUNT_DISABLED_ERROR);
        if (rateLimited) {
          setError(t("tooManyAttempts"));
        } else if (accountDisabled) {
          setError(t("accountDisabled"));
        } else {
          setError(t("loginInvalidCredentials"));
        }
        return;
      }

      const activeSession = await waitForSession();
      if (!activeSession?.user?.role) {
        setError(t("loginSessionFailed"));
        return;
      }

      window.location.assign(
        resolveLoginSuccessRedirect(
          resolveLocale(locale),
          {
            requiresPasswordChange: activeSession.user.requiresPasswordChange,
            needs2FASetup: activeSession.user.needs2FASetup,
            twoFactorVerified: activeSession.user.twoFactorVerified,
            role: activeSession.user.role,
          },
          searchParams.get("callbackUrl"),
          window.location.origin
        )
      );
    } catch {
      setError(t("loginSessionFailed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-4 text-center">
          <div className="flex flex-col items-center gap-4">
            <JCommunitiesLogo height={52} className="max-w-[min(100%,18rem)]" />
            <CardTitle>{t("login")}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <form
            method="post"
            action="#"
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="email">{t("email")}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@company.com"
                required
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t("password")}</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                disabled={loading}
              />
            </div>

            {info ? (
              <div
                role="status"
                className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-100"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <p>{info}</p>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <p>{error}</p>
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t("loginSigningIn") : t("login")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
