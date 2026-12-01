"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { getSession, useSession } from "next-auth/react";
import { AlertCircle, Check, Copy, Loader2 } from "lucide-react";

import {
  getPostAuthRedirect,
  resolveLocale,
} from "@/lib/auth-redirect";
import type { ActionResult } from "@/lib/actions/result";
import {
  isKnownSetupErrorCode,
  postAuthPathAfterBlockedSetup,
  SETUP_QR_RESET_ERRORS,
  shouldRedirectWhenSetupBlocked,
} from "@/lib/auth/setup-2fa-client";
import {
  postAuthJson,
  readJsonResponse,
  PostAuthRequestError,
} from "@/lib/auth/post-auth-json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type SetupData = ActionResult & { secret?: string; qrDataUrl?: string };

async function fetchSetupData(resetFirst = false): Promise<SetupData> {
  if (resetFirst) {
    const resetResponse = await fetch("/api/auth/reset-2fa-setup", {
      method: "POST",
      credentials: "include",
    });
    if (!resetResponse.ok) {
      const body = await readJsonResponse<ActionResult>(resetResponse);
      return body;
    }
  }

  const response = await fetch("/api/auth/setup-2fa", {
    credentials: "include",
    cache: "no-store",
  });

  const data = await readJsonResponse<SetupData>(response);
  if (!response.ok && data.success === false) {
    return data;
  }
  if (!response.ok) {
    const failure = data as ActionResult;
    return {
      success: false,
      error: (!failure.success && failure.error) || `Request failed (${response.status})`,
    };
  }

  return data;
}

async function waitForVerifiedSession(
  update: ReturnType<typeof useSession>["update"]
) {
  await update();

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const session = await getSession();
    if (
      session?.user?.is2FAEnabled &&
      session.user.twoFactorVerified &&
      !session.user.needs2FASetup
    ) {
      return session;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  return getSession();
}

export default function Setup2FAPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { update } = useSession();
  const [secret, setSecret] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [infoMessage, setInfoMessage] = useState("");
  const initialLoadDone = useRef(false);
  const submitInFlight = useRef(false);

  const resolveSetupError = useCallback(
    (code: string | undefined) => {
      if (!code) return t("qrLoadFailed");
      if (code === "Unauthorized") return t("verifyErrors.SESSION_EXPIRED");
      if (code === "SETUP_EXPIRED") {
        return t("setupExpired");
      }
      if (code === "QR_GENERATION_FAILED") return t("qrLoadFailed");
      if (code === "INVALID_CODE") return t("verifyErrors.INVALID_CODE");
      if (isKnownSetupErrorCode(code)) {
        return t(`verifyErrors.${code}` as "verifyErrors.SESSION_EXPIRED");
      }
      return code;
    },
    [t]
  );

  const redirectAfterSetupBlocked = useCallback(async () => {
    await update();
    const session = await getSession();
    if (!session?.user?.role) {
      setNeedsSignIn(true);
      setError(t("loginRequiredForSetup"));
      return;
    }

    window.location.assign(
      postAuthPathAfterBlockedSetup(locale, {
        role: session.user.role,
        requiresPasswordChange: session.user.requiresPasswordChange ?? false,
        twoFactorVerified: session.user.twoFactorVerified ?? false,
      })
    );
  }, [locale, t, update]);

  const loadSetup = useCallback(
    async (forceReset = false) => {
      setLoading(true);
      setError("");
      setInfoMessage("");
      setNeedsSignIn(false);

      try {
        const result = await fetchSetupData(forceReset);
        if (!result.success) {
          if (shouldRedirectWhenSetupBlocked(result.error)) {
            await redirectAfterSetupBlocked();
            return;
          }
          if (result.error === "SESSION_EXPIRED") {
            setNeedsSignIn(true);
            setError(t("loginRequiredForSetup"));
          } else {
            setError(resolveSetupError(result.error));
          }
          setSecret("");
          setQrDataUrl("");
          return;
        }

        setSecret(result.secret ?? "");
        setQrDataUrl(result.qrDataUrl ?? "");
        setToken("");
      } catch (loadError) {
        const message =
          loadError instanceof PostAuthRequestError
            ? loadError.message
            : loadError instanceof Error
              ? loadError.message
              : t("qrLoadFailed");
        setError(message);
        setSecret("");
        setQrDataUrl("");
      } finally {
        setLoading(false);
      }
    },
    [redirectAfterSetupBlocked, resolveSetupError, t]
  );

  useEffect(() => {
    if (initialLoadDone.current) return;
    initialLoadDone.current = true;
    void loadSetup();
  }, [loadSetup]);

  async function copySecret() {
    if (!secret) return;
    await navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitInFlight.current || submitting) {
      return;
    }
    if (!secret) {
      setError(t("setupNotReady"));
      return;
    }

    submitInFlight.current = true;
    setSubmitting(true);
    setError("");

    try {
      const result = await postAuthJson<ActionResult>(
        "/api/auth/confirm-setup-2fa",
        { secret, token }
      );

      if (!result.success) {
        if (shouldRedirectWhenSetupBlocked(result.error)) {
          await redirectAfterSetupBlocked();
          return;
        }
        if (result.error && SETUP_QR_RESET_ERRORS.has(result.error)) {
          await loadSetup(false);
          setInfoMessage(t("qrWasResetScanAgain"));
          return;
        }
        setError(resolveSetupError(result.error));
        return;
      }

      await waitForVerifiedSession(update);
      const refreshed = await getSession();

      if (!refreshed?.user?.role) {
        setError(t("loginSessionFailed"));
        return;
      }

      window.location.assign(
        getPostAuthRedirect(resolveLocale(locale), {
          requiresPasswordChange: refreshed.user.requiresPasswordChange ?? false,
          needs2FASetup: false,
          twoFactorVerified: true,
          role: refreshed.user.role,
        })
      );
    } catch (submitError) {
      const message =
        submitError instanceof PostAuthRequestError
          ? submitError.message
          : submitError instanceof Error
            ? submitError.message
            : t("verifyUnexpectedError");
      setError(message);
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  }

  const busy = loading || submitting;
  const showStartOver = !loading && !secret && !needsSignIn;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("setup2fa")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("scanQr")}</p>

          {infoMessage ? (
            <div
              role="status"
              className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm text-foreground"
            >
              {infoMessage}
            </div>
          ) : null}

          {loading ? (
            <div className="flex flex-col items-center gap-2 py-6">
              <Loader2 className="size-8 animate-spin text-muted-foreground" />
              <p className="text-center text-sm text-muted-foreground">
                {t("loadingQr")}
              </p>
            </div>
          ) : qrDataUrl ? (
            <div className="mx-auto w-full max-w-sm rounded-xl border bg-white p-4 shadow-sm sm:p-6">
              <p className="mb-3 text-center text-sm text-muted-foreground">
                {t("scanQrLargeHint")}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={t("qrAlt")}
                width={336}
                height={336}
                className="mx-auto block h-auto w-full max-w-[336px] min-w-[min(100%,280px)]"
              />
            </div>
          ) : (
            <div className="space-y-2 text-center">
              <div
                role="alert"
                className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-start text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <p>{error || t("qrLoadFailed")}</p>
              </div>
            </div>
          )}

          {showStartOver ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => {
                initialLoadDone.current = false;
                void loadSetup(true);
              }}
            >
              {t("startOver")}
            </Button>
          ) : null}

          {secret ? (
            <div className="space-y-3 rounded-md border bg-muted/40 p-3 text-sm">
              <div>
                <p className="mb-1 font-medium">{t("manualSecret")}</p>
                <div className="flex items-start gap-2">
                  <p className="flex-1 break-all font-mono text-xs">{secret}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => void copySecret()}
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copied ? t("copied") : t("copyKey")}
                  </Button>
                </div>
              </div>
              <ol className="list-decimal space-y-1 ps-4 text-muted-foreground">
                <li>{t("manualStep1")}</li>
                <li>{t("manualStep2")}</li>
                <li>{t("manualStep3", { name: "NJD CRM" })}</li>
                <li>{t("manualStep4")}</li>
              </ol>
              <p className="text-xs text-muted-foreground">{t("manualTip")}</p>
            </div>
          ) : null}

          {!loading && !secret && needsSignIn ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                window.location.assign(
                  `/${resolveLocale(locale)}/login?reason=session_expired`
                );
              }}
            >
              {t("returnToSignIn")}
            </Button>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="token">{t("enterCode")}</Label>
              <Input
                id="token"
                value={token}
                onChange={(e) =>
                  setToken(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                disabled={busy || !secret}
              />
            </div>
            {error && secret ? (
              <div
                role="alert"
                className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <p>{error}</p>
              </div>
            ) : null}
            <Button
              type="submit"
              className="w-full"
              disabled={busy || !secret || token.length !== 6}
            >
              {submitting ? t("verifying") : t("continue")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}