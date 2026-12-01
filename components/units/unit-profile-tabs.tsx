"use client";

import { usePathname, useRouter } from "next/navigation";

import { Tabs } from "@/components/ui/tabs";

export type UnitProfileTab = "client" | "financials" | "legal" | "timeline";

export function UnitProfileTabs({
  defaultTab,
  children,
}: {
  defaultTab: UnitProfileTab;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Tabs
      key={defaultTab}
      defaultValue={defaultTab}
      onValueChange={(next) => {
        router.replace(`${pathname}?tab=${next}`, { scroll: false });
      }}
    >
      {children}
    </Tabs>
  );
}