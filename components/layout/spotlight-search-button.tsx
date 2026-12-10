"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useSpotlightSearchOptional } from "@/components/layout/spotlight-search-context";
import { cn } from "@/lib/utils";

function shortcutLabel(): string {
  if (typeof navigator !== "undefined" && /Mac/i.test(navigator.platform)) {
    return "⌘K";
  }
  return "Ctrl+K";
}

export function SpotlightSearchButton({ className }: { className?: string }) {
  const t = useTranslations("spotlight");
  const spotlight = useSpotlightSearchOptional();
  if (!spotlight) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        "hidden h-9 gap-2 border-border/70 bg-background/70 font-normal text-muted-foreground sm:inline-flex",
        className
      )}
      onClick={() => spotlight.setOpen(true)}
      aria-label={t("title")}
    >
      <Search className="size-4 shrink-0 opacity-70" />
      <span className="max-w-[12rem] truncate">{t("title")}</span>
      <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground md:inline">
        {shortcutLabel()}
      </kbd>
    </Button>
  );
}

export function SpotlightSearchButtonMobile({ className }: { className?: string }) {
  const t = useTranslations("spotlight");
  const spotlight = useSpotlightSearchOptional();
  if (!spotlight) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("sm:hidden", className)}
      onClick={() => spotlight.setOpen(true)}
      aria-label={t("title")}
    >
      <Search className="size-5" />
    </Button>
  );
}