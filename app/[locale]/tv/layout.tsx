import { auth } from "@/lib/auth";
import { resolveLocale } from "@/lib/auth-redirect";
import { canAccessTvPage } from "@/lib/tv/tv-access";
import { redirect } from "next/navigation";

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
  const session = await auth();

  if (!session?.user || session.error) {
    redirect(`/${safeLocale}/login?reason=session_expired`);
  }

  if (!canAccessTvPage(session.user.role)) {
    redirect(`/${safeLocale}/dashboard`);
  }

  return (
    <div className="dark min-h-screen bg-[#060b14] text-slate-100">{children}</div>
  );
}