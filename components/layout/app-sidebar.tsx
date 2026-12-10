"use client";

import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  Database,
  FileUp,
  HardHat,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  Users,
  Shield,
  ShieldAlert,
  FileText,
  Gauge,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import type { Role } from "@prisma/client";
import { getCoreNavItems, getNavItems } from "@/lib/rbac";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/actions/auth";
import { cn } from "@/lib/utils";
import { AdminNavGroups } from "@/components/layout/admin-nav-groups";
import { SidebarActivityNotificationsLink } from "@/components/layout/sidebar-activity-notifications-link";
import { SidebarOperationsRequestsLink } from "@/components/layout/sidebar-operations-requests-link";
import { GlobalAnnouncementBanner } from "@/components/layout/global-announcement-banner";
import { GlobalSpotlight } from "@/components/layout/global-spotlight";
import {
  SpotlightSearchButton,
  SpotlightSearchButtonMobile,
} from "@/components/layout/spotlight-search-button";
import { SpotlightSearchProvider } from "@/components/layout/spotlight-search-context";
import { clearSpotlightRecentlyViewed } from "@/lib/spotlight/recently-viewed";
import { LiveRefresh } from "@/components/layout/live-refresh";
import { AppUpdateBar } from "@/components/layout/app-update-bar";
import { SessionSync } from "@/components/layout/session-sync";
import { JCommunitiesLogo } from "@/components/brand/j-communities-logo";

const iconMap = {
  dashboard: LayoutDashboard,
  executive: BarChart3,
  operations: ListChecks,
  operationsRequests: FileText,
  overdueTasks: ClipboardList,
  requests: FileText,
  cases: ClipboardList,
  units: Building2,
  engineering: HardHat,
  legalHome: Shield,
  financeHome: BarChart3,
  users: Users,
  imports: FileUp,
  auditLogs: ScrollText,
  backups: Database,
  loginHistory: Shield,
  twoFactorRequests: ShieldAlert,
  systemHealth: Gauge,
  notificationsLog: Bell,
  activityNotifications: Bell,
  systemSettings: Settings,
  system: Settings,
} as const;

function DashboardTopBar({ spotlightSearch }: { spotlightSearch: boolean }) {
  const locale = useLocale();

  return (
    <header className="sticky top-0 z-50 -mx-4 mb-5 border-b border-border/50 bg-background/80 px-4 py-3 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60 md:-mx-6 md:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 [dir=rtl]:flex-row-reverse">
          <SidebarTrigger className="shrink-0 transition-transform duration-300 active:scale-95" />
          <JCommunitiesLogo
            height={26}
            className="max-w-[min(100%,12rem)] md:hidden"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {spotlightSearch ? (
            <>
              <SpotlightSearchButtonMobile />
              <SpotlightSearchButton />
            </>
          ) : null}
          <NotificationBell locale={locale} />
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
    </header>
  );
}

export function AppSidebar({ role }: { role: Role }) {
  const locale = useLocale();
  const t = useTranslations("nav");
  const tCommon = useTranslations("common");
  const pathname = usePathname();
  const coreItems = getCoreNavItems(role);
  const flatItems =
    role === "SUPER_ADMIN" ? coreItems : getNavItems(role);
  const isRtl = locale === "ar";

  return (
    <Sidebar collapsible="icon" side={isRtl ? "right" : "left"}>
      <SidebarHeader className="border-b border-border/50 px-4 py-4">
        <div className="flex min-w-0 items-center justify-start px-0.5">
          <JCommunitiesLogo
            height={34}
            className="w-[10.5rem] max-w-full group-data-[collapsible=icon]:w-8 group-data-[collapsible=icon]:overflow-hidden"
          />
        </div>
      </SidebarHeader>
      <SidebarContent className="px-1 py-2">
        <SidebarGroup>
          <SidebarGroupLabel className="font-heading text-xs uppercase tracking-wider text-muted-foreground/80">
            {tCommon("menu")}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {flatItems.map((item) => {
                if (item.key === "activityNotifications") {
                  return <SidebarActivityNotificationsLink key={item.href} />;
                }
                if (item.key === "operationsRequests") {
                  return <SidebarOperationsRequestsLink key={item.href} />;
                }
                const Icon = iconMap[item.key];
                const active =
                  item.href === "/system"
                    ? pathname === "/system"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={active}
                      className={cn(
                        "rounded-lg [dir=rtl]:flex-row-reverse",
                        active && "bg-primary/10"
                      )}
                      render={<Link href={item.href} />}
                    >
                      {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
                      <span>{t(item.key)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
            {role === "SUPER_ADMIN" ? <AdminNavGroups /> : null}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 border-t border-border/50 p-3">
        <form
          action={signOutAction}
          onSubmit={() => {
            clearSpotlightRecentlyViewed();
          }}
        >
          <Button
            variant="outline"
            className="w-full transition-all duration-300 hover:bg-primary/5 active:scale-[0.98]"
            type="submit"
          >
            {tCommon("signOut")}
          </Button>
        </form>
      </SidebarFooter>
    </Sidebar>
  );
}

export function DashboardShell({
  role,
  announcementText,
  sessionCookieStale = false,
  children,
}: {
  role: Role;
  announcementText?: string | null;
  /** The session cookie carries an older role than the database (see SessionSync). */
  sessionCookieStale?: boolean;
  children: React.ReactNode;
}) {
  const spotlightEnabled = role !== "ENGINEER";

  return (
    <SidebarProvider>
      <LiveRefresh />
      <SessionSync cookieStale={sessionCookieStale} />
      <SpotlightSearchProvider>
        {spotlightEnabled ? <GlobalSpotlight /> : null}
        <AppSidebar role={role} />
        <SidebarInset className="min-h-svh min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="flex min-h-full flex-col p-4 md:p-6">
            {announcementText ? (
              <GlobalAnnouncementBanner text={announcementText} />
            ) : null}
            <AppUpdateBar />
            <DashboardTopBar spotlightSearch={spotlightEnabled} />
            <div className="flex-1 animate-fade-in">{children}</div>
          </div>
        </SidebarInset>
      </SpotlightSearchProvider>
    </SidebarProvider>
  );
}
