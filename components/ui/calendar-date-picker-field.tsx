"use client";

import { format } from "date-fns";
import { ar, enUS } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

function parseDateValue(value: string): Date | undefined {
  if (!value) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
  );
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function CalendarDatePickerField({
  id,
  label,
  value,
  onChange,
  disabled,
  locale,
  name,
  required,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  locale: string;
  name?: string;
  required?: boolean;
  placeholder?: string;
}) {
  const emptyLabel = placeholder?.trim() || "—";
  const dateLocale = locale === "ar" ? ar : enUS;
  const selected = parseDateValue(value);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {name ? (
        <input type="hidden" name={name} value={value} readOnly />
      ) : null}
      <Popover>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              disabled={disabled}
              className={cn(
                "h-9 w-full justify-start text-start font-normal",
                !selected && "text-muted-foreground"
              )}
            >
              <CalendarIcon className="size-4 opacity-60" />
              {selected
                ? format(selected, "PPP", { locale: dateLocale })
                : emptyLabel}
            </Button>
          }
        />
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            locale={dateLocale}
            onSelect={(date) => {
              onChange(date ? format(date, "yyyy-MM-dd") : "");
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}