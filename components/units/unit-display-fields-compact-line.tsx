"use client";

import { useTranslations } from "next-intl";

import { useDomainLabels } from "@/hooks/use-domain-labels";
import {
  formatUnitDisplayDate,
  type SerializableUnitDisplayFields,
} from "@/lib/units/unit-display-fields";
import { cn } from "@/lib/utils";

/** The "Delivery … · Contract … · Finishing …" text, for lines and tooltips. */
export function useUnitDisplayFieldsLine(
  fields: SerializableUnitDisplayFields,
  locale: string
) {
  const t = useTranslations("units.displayFieldsCompact");
  const tSummary = useTranslations("units.csSummary");
  const labels = useDomainLabels();

  const delivery =
    formatUnitDisplayDate(fields.deliveryDate, locale) ?? tSummary("notSet");
  const contract =
    formatUnitDisplayDate(fields.saleContractDate, locale) ?? tSummary("notSet");
  const finishing = fields.finishingType
    ? labels.finishingType(fields.finishingType)
    : tSummary("notSet");

  return `${t("delivery")} ${delivery} · ${t("contract")} ${contract} · ${t("finishing")} ${finishing}`;
}

export function UnitDisplayFieldsCompactLine({
  fields,
  locale,
  className,
  maxWidthClass = "max-w-[14rem]",
}: {
  fields: SerializableUnitDisplayFields;
  locale: string;
  className?: string;
  /** Narrower for dense tables at 1024px */
  maxWidthClass?: string;
}) {
  const line = useUnitDisplayFieldsLine(fields, locale);

  return (
    <p
      className={cn(
        "truncate text-xs leading-snug text-muted-foreground whitespace-nowrap",
        maxWidthClass,
        className
      )}
      title={line}
    >
      {line}
    </p>
  );
}
