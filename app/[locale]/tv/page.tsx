import { TvExecutiveDisplay } from "@/components/tv/tv-executive-display";
import { isInfrastructureError } from "@/lib/prisma/infrastructure-error";
import { getTvDisplayStats } from "@/lib/tv/tv-stats";
import { emptyTvDisplayStats } from "@/lib/tv/empty-tv-display-stats";

export const dynamic = "force-dynamic";

export default async function TvExecutivePage() {
  let initialData = emptyTvDisplayStats();
  let initialOffline = false;

  try {
    initialData = await getTvDisplayStats();
  } catch (error) {
    if (isInfrastructureError(error)) {
      initialOffline = true;
    } else {
      throw error;
    }
  }

  return (
    <TvExecutiveDisplay initialData={initialData} initialOffline={initialOffline} />
  );
}