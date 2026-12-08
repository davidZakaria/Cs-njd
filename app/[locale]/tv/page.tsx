import { getTvDisplayStats } from "@/lib/tv/tv-stats";
import { TvExecutiveDisplay } from "@/components/tv/tv-executive-display";

export const dynamic = "force-dynamic";

export default async function TvExecutivePage() {
  const initialData = await getTvDisplayStats();
  return <TvExecutiveDisplay initialData={initialData} />;
}