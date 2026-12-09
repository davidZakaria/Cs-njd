import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant feedback for every dashboard navigation.
 *
 * Without a loading boundary the App Router keeps showing the previous page
 * (and the old URL/sidebar highlight) until the whole next page has rendered
 * on the server, so clicks on heavy routes such as Cases felt frozen. This
 * skeleton is prefetched with the layout, so it appears the moment a link is
 * clicked. It intentionally contains no text.
 */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-9 w-56 max-w-full bg-muted-foreground/20" />
        <Skeleton className="h-4 w-80 max-w-full bg-muted-foreground/15" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton
            key={index}
            className="h-24 w-full rounded-xl bg-muted-foreground/20"
          />
        ))}
      </div>
      <div className="space-y-2 rounded-xl bg-card p-4 shadow-card ring-1 ring-border">
        <Skeleton className="h-9 w-full max-w-md bg-muted-foreground/20" />
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-full bg-muted-foreground/15" />
        ))}
      </div>
    </div>
  );
}
