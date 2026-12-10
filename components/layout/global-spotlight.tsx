"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Building2 } from "lucide-react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import {
  resolveSpotlightRecentUnits,
  searchUnitsSpotlight,
  type SpotlightSearchResult,
} from "@/lib/actions/spotlight-search";
import { useRouter } from "@/i18n/navigation";
import { useSpotlightSearch } from "@/components/layout/spotlight-search-context";
import {
  readSpotlightRecentlyViewed,
  recordSpotlightRecentlyViewed,
} from "@/lib/spotlight/recently-viewed";
import { shouldApplySpotlightSearchResult } from "@/lib/spotlight/search-controller";

const SEARCH_DEBOUNCE_MS = 250;

export function GlobalSpotlight() {
  const t = useTranslations("spotlight");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { open, setOpen, toggle } = useSpotlightSearch();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpotlightSearchResult[]>([]);
  const [recentResults, setRecentResults] = useState<SpotlightSearchResult[]>(
    []
  );
  const [showRecent, setShowRecent] = useState(false);
  const [pending, startTransition] = useTransition();
  const requestIdRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadRecent = useCallback(() => {
    const stored = readSpotlightRecentlyViewed();
    if (stored.length === 0) {
      setRecentResults([]);
      setShowRecent(false);
      return;
    }
    startTransition(async () => {
      const rows = await resolveSpotlightRecentUnits(stored.map((s) => s.unitId));
      setRecentResults(rows);
      setShowRecent(rows.length > 0);
    });
  }, []);

  const runSearch = useCallback(
    (value: string) => {
      setQuery(value);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      const trimmed = value.trim();
      if (trimmed.length === 0) {
        loadRecent();
        setResults([]);
        return;
      }
      if (trimmed.length < 2) {
        setResults([]);
        setShowRecent(false);
        return;
      }

      setShowRecent(false);
      const nextId = ++requestIdRef.current;
      debounceTimerRef.current = setTimeout(() => {
        startTransition(async () => {
          const items = await searchUnitsSpotlight(value);
          if (!shouldApplySpotlightSearchResult(nextId, requestIdRef.current)) {
            return;
          }
          setResults(items);
        });
      }, SEARCH_DEBOUNCE_MS);
    },
    [loadRecent]
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") {
        return;
      }
      event.preventDefault();
      if (!open) {
        requestIdRef.current += 1;
        loadRecent();
      }
      toggle();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loadRecent, open, toggle]);

  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      setOpen(newOpen);
      if (newOpen) {
        setQuery("");
        requestIdRef.current += 1;
        loadRecent();
        setResults([]);
      } else {
        setQuery("");
        setResults([]);
        setRecentResults([]);
        setShowRecent(false);
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
      }
    },
    [loadRecent, setOpen]
  );

  function navigate(item: SpotlightSearchResult) {
    recordSpotlightRecentlyViewed({
      unitId: item.unitId,
      unitCode: item.unitCode,
      projectName: item.projectName,
    });
    setOpen(false);
    router.push(`/units/${item.unitId}`);
  }

  const trimmedQuery = query.trim();
  const showMinCharsHint =
    trimmedQuery.length > 0 && trimmedQuery.length < 2 && !pending;
  const listItems = trimmedQuery.length >= 2 ? results : [];
  const emptyLabel = pending
    ? tCommon("loading")
    : showMinCharsHint
      ? t("minChars")
      : trimmedQuery.length >= 2
        ? t("noResults")
        : null;

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={t("title")}
      description={t("placeholder")}
      shouldFilter={false}
    >
      <CommandInput
        placeholder={t("placeholder")}
        value={query}
        onValueChange={runSearch}
      />
      <CommandList>
        {emptyLabel ? <CommandEmpty>{emptyLabel}</CommandEmpty> : null}
        {showRecent && trimmedQuery.length === 0 ? (
          <CommandGroup heading={t("recentlyViewed")}>
            {recentResults.map((item) => (
              <CommandItem
                key={`recent-${item.unitId}`}
                value={item.unitId}
                onSelect={() => navigate(item)}
              >
                <Building2 className="text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.unitCode}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.projectName}
                  </p>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {listItems.length > 0 ? (
          <CommandGroup>
            {listItems.map((item) => (
              <CommandItem
                key={item.unitId}
                value={item.unitId}
                onSelect={() => navigate(item)}
              >
                <Building2 className="text-muted-foreground" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="truncate font-medium">{item.unitCode}</p>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {item.matchedCoOwnerName ? (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                        {t("coOwner")}
                      </Badge>
                    ) : null}
                    <p className="truncate">
                      {item.matchedCoOwnerName ?? item.clientName} ·{" "}
                      {item.projectName}
                    </p>
                    {item.matchedMaskedPhone ? (
                      <span className="shrink-0 font-mono text-[11px]">
                        {item.matchedMaskedPhone}
                      </span>
                    ) : null}
                  </div>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}