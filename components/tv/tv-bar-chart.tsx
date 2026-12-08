import { formatTvInteger } from "@/components/tv/tv-format";
import { cn } from "@/lib/utils";

export type TvBarRow = {
  label: string;
  value: number;
  max?: number;
};

type TvBarChartProps = {
  rows: TvBarRow[];
  className?: string;
};

export function TvBarChart({ rows, className }: TvBarChartProps) {
  const peak = Math.max(1, ...rows.map((row) => row.value), ...(rows.map((r) => r.max ?? 0)));

  return (
    <ul className={cn("flex flex-col gap-3", className)}>
      {rows.map((row) => {
        const width = Math.round((row.value / peak) * 100);
        return (
          <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
            <div className="min-w-0">
              <p className="truncate text-base text-slate-300 md:text-lg lg:text-xl">
                {row.label}
              </p>
              <div className="mt-2 h-4 overflow-hidden rounded-full bg-slate-800 md:h-5 lg:h-6">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-700"
                  style={{ width: `${width}%` }}
                />
              </div>
            </div>
            <span className="tabular-nums text-3xl font-semibold text-white md:text-4xl">
              {formatTvInteger(row.value)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}