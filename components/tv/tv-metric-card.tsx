import { formatTvInteger } from "@/components/tv/tv-format";
import { cn } from "@/lib/utils";

type TvMetricCardProps = {
  label: string;
  value: number | string;
  hint?: string;
  accent?: "gold" | "sky" | "rose" | "emerald" | "slate";
  className?: string;
};

const accentRing: Record<NonNullable<TvMetricCardProps["accent"]>, string> = {
  gold: "border-amber-500/40 bg-amber-500/5",
  sky: "border-sky-400/40 bg-sky-400/5",
  rose: "border-rose-400/40 bg-rose-400/5",
  emerald: "border-emerald-400/40 bg-emerald-400/5",
  slate: "border-slate-500/40 bg-slate-800/60",
};

export function TvMetricCard({
  label,
  value,
  hint,
  accent = "slate",
  className,
}: TvMetricCardProps) {
  return (
    <div
      className={cn(
        "flex min-h-[7.5rem] flex-col justify-between rounded-2xl border px-5 py-4 shadow-lg shadow-black/30",
        accentRing[accent],
        className
      )}
    >
      <p className="text-lg font-medium tracking-wide text-slate-300 md:text-xl lg:text-2xl">
        {label}
      </p>
      <p className="tabular-nums text-5xl font-bold leading-none text-white md:text-6xl xl:text-7xl 2xl:text-8xl">
        {typeof value === "number" ? formatTvInteger(value) : value}
      </p>
      {hint ? <p className="text-sm text-slate-400 md:text-base">{hint}</p> : null}
    </div>
  );
}