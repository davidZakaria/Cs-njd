import { resolveLocale } from "@/lib/auth-redirect";
import { canAccessTvPage } from "@/lib/tv/tv-access";
import { readTvPageSession } from "@/lib/tv/tv-api-session";
import { redirect } from "next/navigation";
import { AppUpdateBar } from "@/components/layout/app-update-bar";

export const dynamic = "force-dynamic";

export default async function TvLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = resolveLocale(locale);
  const sessionResult = await readTvPageSession();

  if (sessionResult.kind === "unauthorized") {
    redirect(`/${safeLocale}/login?reason=session_expired`);
  }

  if (
    sessionResult.kind === "ok" &&
    !canAccessTvPage(sessionResult.session.user.role)
  ) {
    redirect(`/${safeLocale}/dashboard`);
  }

  return (
    <div className="dark min-h-screen bg-[#060b14] text-slate-100">
      {/* Renders nothing; reloads the wall after a deploy so it never runs an old build. */}
      <AppUpdateBar kiosk />
      {children}
    </div>
  );
}
