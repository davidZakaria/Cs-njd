"use client";

import type { ArchiveFileKind } from "@prisma/client";
import { useLocale } from "next-intl";

import { ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED } from "@/lib/archive-request/document-kinds";
import { archiveFileKindLabel } from "@/lib/archive-file-request/kind-labels";
import { cn } from "@/lib/utils";

export function ArchiveRequestDocumentChecklist({
  value,
  onChange,
  disabled,
  className,
}: {
  value: ArchiveFileKind[];
  onChange: (next: ArchiveFileKind[]) => void;
  disabled?: boolean;
  className?: string;
}) {
  const locale = useLocale() as "en" | "ar";
  const otherLocale = locale === "ar" ? "en" : "ar";

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {ARCHIVE_REQUEST_DOCUMENT_KINDS_ORDERED.map((kind) => {
          const checked = value.includes(kind);
          const primary = archiveFileKindLabel(kind, locale);
          const secondary = archiveFileKindLabel(kind, otherLocale);
          return (
            <li key={kind}>
              <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border/60 px-3 py-2 text-sm hover:bg-muted/30">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => {
                    onChange(
                      checked
                        ? value.filter((k) => k !== kind)
                        : [...value, kind]
                    );
                  }}
                />
                <span>
                  <span
                    className="font-medium"
                    lang={locale === "ar" ? "ar" : undefined}
                    dir={locale === "ar" ? "rtl" : undefined}
                  >
                    {primary}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {secondary}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}